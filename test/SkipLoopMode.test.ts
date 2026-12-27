import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { LavaShark, RepeatMode, Track } from 'lavashark';

import { PlayFirstCommand } from '../src/commands/PlayFirstCommand.js';
import { SkipCommand } from '../src/commands/SkipCommand.js';
import { SkipButtonHandler } from '../src/lib/handlers/SkipButtonHandler.js';
import { PlayerSession } from '../src/lib/PlayerSession.js';
import { QueueLimitManager } from '../src/lib/QueueLimitManager.js';

import type { Player } from 'lavashark';


const EMPTY = 'commands:MESSAGE_SKIP_EMPTY_DISCONNECT';

const makeTrack = (name: string) => new Track({
    encoded: name,
    info: {
        identifier: name, title: name, author: 'a', length: 600_000, position: 0,
        isSeekable: true, isStream: false, uri: `http://test/${name}`, sourceName: 'http'
    }
} as never);

/** A player that plays `first`, on a node that reports the end of a track it is told to stop */
const setup = async (repeatMode: RepeatMode, queued: string[] = []) => {
    const shark = new LavaShark({ nodes: [{ id: 'n', hostname: '127.0.0.1', port: 1, password: 'x' }], sendWS: () => {} });
    const started: string[] = [];
    const node = {
        identifier: 'n',
        rest: {
            updatePlayer: async (_guild: string, options: { track?: { encoded: string | null } }) => {
                const encoded = options.track?.encoded;
                if (encoded === null) setImmediate(() => player.handleTrackEnd('stopped' as never));
                else if (encoded) started.push(encoded);
            }
        }
    };
    mock.method(shark, 'bestNode', async () => node);

    const player: Player = shark.createPlayer({ guildId: 'guild', voiceChannelId: 'voice' });
    player.node = node as never;
    player.setting = { queuePage: null, volume: null, fairQueueRotation: [] };
    for (const name of ['first', ...queued]) player.queue.add(makeTrack(name));
    player.setRepeatMode(repeatMode);
    await player.play();

    const state = () => ({
        started, queued: player.queue.tracks.map((track) => track.title), repeatMode: player.repeatMode
    });
    return { shark, player, state };
};

/**
 * Wait for the node to report the end of the track and the player to move on. An immediate
 * runs after the one of the node however busy the machine is, which a timer does not.
 */
const settle = () => new Promise((resolve) => setImmediate(resolve));
const bot = {
    config: { command: { requesterOnly: [] }, bot: { volume: { default: 50 }, embedsColors: { message: '#ffffff' } } },
    i18n: { t: (key: string) => key },
    guildLanguageManager: { get: () => undefined },
    logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
};

describe('skipping and the loop mode', () => {
    afterEach(() => mock.restoreAll());

    /** Run `skip` and return what the channel was told */
    const skipCommand = async (shark: LavaShark) => {
        const send = mock.fn(async (_message: { content: string }) => {});
        const context = {
            guildId: 'guild', channel: { send }, sendTyping: async () => {},
            isMessage: () => true, isInteraction: () => false, getMessage: () => ({}),
            react: async () => {}, t: (key: string) => key
        };

        await new SkipCommand().execute(bot as never, { lavashark: shark } as never, context as never);
        await settle();

        return send.mock.calls.map((call) => call.arguments[0].content);
    };

    /** Press the skip button and return what the user was told */
    const skipButton = async (player: Player) => {
        mock.method(SkipButtonHandler as unknown as { checkPermission: () => Promise<boolean> }, 'checkPermission', async () => true);
        const reply = mock.fn(async (_message: { content: string }) => {});

        await SkipButtonHandler.handle(bot as never, {} as never, { guildId: 'guild', reply, deferUpdate: async () => {} } as never, player);
        await settle();

        return reply.mock.calls.map((call) => call.arguments[0].content);
    };

    for (const [name, skip] of [
        ['command', (shark: LavaShark, _player: Player) => skipCommand(shark)],
        ['button', (_shark: LavaShark, player: Player) => skipButton(player)]
    ] as const) {
        it(`${name}: goes on with the next track and keeps repeating one track`, async () => {
            const { shark, player, state } = await setup(RepeatMode.TRACK, ['next']);

            assert.deepEqual(await skip(shark, player), []);
            assert.deepEqual(state(), { started: ['first', 'next'], queued: [], repeatMode: RepeatMode.TRACK });
        });

        it(`${name}: says nothing is left after the only track, repeated or not`, async () => {
            const { shark, player, state } = await setup(RepeatMode.TRACK);

            assert.deepEqual(await skip(shark, player), [EMPTY]);
            assert.deepEqual(state().started, ['first']);
        });

        it(`${name}: plays the only track of a repeating queue again`, async () => {
            const { shark, player, state } = await setup(RepeatMode.QUEUE);

            assert.deepEqual(await skip(shark, player), []);
            assert.deepEqual(state().started, ['first', 'first']);
        });
    }

    for (const [name, repeatMode] of [['one track', RepeatMode.TRACK], ['the queue', RepeatMode.QUEUE]] as const) {
        it(`playfirst: keeps repeating ${name} and queues the interrupted track once`, async () => {
            const { shark, player, state } = await setup(repeatMode, ['next']);
            mock.method(shark, 'search', async () => ({ loadType: 'track', tracks: [makeTrack('now')] }));
            mock.method(PlayerSession, 'ensure', async () => player);
            mock.method(QueueLimitManager, 'canAddSongs', () => ({ canAdd: true }) as never);
            const message = { author: {}, member: { voice: { channel: {} } } };
            const context = {
                guildId: 'guild', member: message.member, user: { id: 'u' }, args: ['now'], sendTyping: async () => {},
                isMessage: () => true, isInteraction: () => false, getMessage: () => message,
                react: async () => {}, t: (key: string) => key
            };

            await new PlayFirstCommand().execute(bot as never, { lavashark: shark } as never, context as never);
            await settle();

            assert.deepEqual(state(), { started: ['first', 'now'], queued: ['next', 'first'], repeatMode });
        });
    }
});
