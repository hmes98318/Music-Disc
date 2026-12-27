import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { PlayLastCommand } from '../src/commands/PlayLastCommand.js';
import { CommandValidator } from '../src/events/discord/base/CommandValidator.js';
import { PlayerSession } from '../src/lib/PlayerSession.js';
import { RadioSession } from '../src/lib/RadioSession.js';


describe('PlayLastCommand', () => {
    afterEach(() => mock.restoreAll());

    /** Run the command against a player that already plays, as one restored from the saved queue */
    const run = async () => {
        const added: unknown[] = [];
        const message = { author: {}, member: { voice: { channel: {} } } };
        const player = {
            setting: { volume: null },
            playing: true,
            current: { title: 'song' },
            queue: { tracks: [] },
            metadata: undefined as unknown,
            addTracks: () => added.push(player.metadata)
        };
        const ensure = mock.method(PlayerSession, 'ensure', async () => {
            player.metadata = message;
            return player;
        });
        const context = {
            guildId: 'guild',
            member: message.member,
            user: {},
            sendTyping: async () => {},
            isMessage: () => true,
            getMessage: () => message,
            react: mock.fn(async () => {}),
            reply: mock.fn(async () => {})
        };
        const log = { error: (_message: string, error: unknown) => { throw error; } };
        const bot = { guildVolumeManager: { get: () => undefined }, logger: { child: () => log }, config: { bot: { volume: { default: 50 } } } };
        const client = { lavashark: { getPlayer: () => player }, lastPlayedTracks: new Map([['guild', { title: 'last' }]]) };

        await new PlayLastCommand().execute(bot as never, client as never, context as never);

        return { added, context, ensure, message };
    };

    it('adds the current track after the player knows the command, without moving the player', async () => {
        const { added, ensure, message } = await run();

        assert.deepEqual(added, [message]);
        assert.equal(ensure.mock.callCount(), 0);
    });

    it('leaves the announcement to the track event while playing', async () => {
        const { context } = await run();

        assert.equal(context.react.mock.callCount(), 1);
        assert.equal(context.reply.mock.callCount(), 0);
    });

    it('announces once when the last played track takes over a radio', async () => {
        mock.method(RadioSession, 'isActive', () => true);

        const { added, context, message } = await run();

        assert.deepEqual(added, [message]);
        assert.equal(context.react.mock.callCount(), 1);
        assert.equal(context.reply.mock.callCount(), 0);
    });
});

describe('PlayLastCommand voice channel rule', () => {
    it('is refused from another voice channel than the bot is in', async () => {
        const bot = { guildLanguageManager: { get: () => undefined }, config: { bot: { embedsColors: { error: '#ffffff' } } }, i18n: { t: (key: string) => key } };
        const client = { guilds: { fetch: async () => ({ members: { me: { voice: { channel: {}, channelId: 'bot channel' } } } }) } };
        const source = { user: { username: 'user' }, commandName: 'playlast', reply: mock.fn(async () => {}) };
        const member = { voice: { channel: { id: 'another channel' } } };

        const result = await CommandValidator.validateVoiceChannel(
            bot as never, client as never, source as never, new PlayLastCommand(), member as never, 'guild',
        );

        assert.equal(result.valid, false);
        assert.equal(source.reply.mock.callCount(), 1);
    });
});
