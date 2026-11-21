import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, describe, it, mock } from 'node:test';
import { LavaShark, RepeatMode, Track } from 'lavashark';

import { QueueEndEvent } from '../src/events/lavashark/QueueEndEvent.js';
import { RawEvent } from '../src/events/lavashark/RawEvent.js';
import { TrackEndEvent } from '../src/events/lavashark/TrackEndEvent.js';
import { TrackExceptionEvent } from '../src/events/lavashark/TrackExceptionEvent.js';
import { TrackStartEvent } from '../src/events/lavashark/TrackStartEvent.js';
import { TrackStuckEvent } from '../src/events/lavashark/TrackStuckEvent.js';
import { PlayerSession } from '../src/lib/PlayerSession.js';
import { QueuePersistence } from '../src/lib/QueuePersistence.js';
import { isShardTrackFailureMessage } from '../src/lib/shard/ShardMessages.js';

import type { Player } from 'lavashark';


// The package does not export it; the messages of Lavalink are fed to the real handlers of LavaShark
const require = createRequire(import.meta.url);
const Node = require('../node_modules/lavashark/dist/src/lib/Node.js').default;

const ABORTED = 'events:MESSAGE_TRACK_FAILURES_ABORTED';

const settle = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));
const later = (run: () => void) => setTimeout(run, 5);

const makeTrack = (name: string, uri: string | null = `http://test/${name}`) => new Track({
    encoded: name,
    info: {
        identifier: name, title: name, author: 'a', length: 600_000, position: 0,
        isSeekable: true, isStream: false, uri: uri as string, sourceName: 'http'
    }
} as never);

/**
 * A guild player on a fake Lavalink. The name of a track decides what happens to it:
 * `bad` raises an exception, `late` raises it after the end, `stuck` sends no audio,
 * `long` keeps playing and any other one finishes.
 */
const setup = async () => {
    const started: string[] = [];
    const notices: string[] = [];
    const reports: { title: string }[] = [];
    const seeks: number[] = [];
    let onAir: string | null = null;

    const shark = new LavaShark({ nodes: [{ id: 'n', hostname: '127.0.0.1', port: 1, password: 'x' }], sendWS: () => {} });
    const node = Object.create(Node.prototype);
    const send = (type: string, name: string, data: object = {}) => node.message({
        data: JSON.stringify({
            op: 'event', type, guildId: 'guild',
            track: { encoded: name, info: { title: name, uri: `http://test/${name}`, sourceName: 'http' } },
            ...data
        })
    });
    const end = (name: string, reason: string) => {
        onAir = null;
        send('TrackEndEvent', name, { reason });
    };
    const fail = (name: string) => send('TrackExceptionEvent', name, { exception: { message: 'boom', severity: 'fault', cause: '404' } });

    node.lavashark = shark;
    node.options = { id: 'n' };
    node.rest = {
        updatePlayer: async (_guild: string, options: { track?: { encoded: string | null }; position?: number }) => {
            const track = options.track;
            if (!track) {
                if (options.position !== undefined) seeks.push(options.position);
                return;
            }
            const name = track.encoded;
            if (name === null) {
                const stopped = onAir;
                if (stopped) later(() => end(stopped, 'stopped'));
                return;
            }
            // A repeating queue never ends by itself
            if (started.length >= 8) return;

            onAir = name;
            started.push(name);
            later(() => {
                if (onAir !== name) return;
                send('TrackStartEvent', name);

                if (name.startsWith('bad')) {
                    fail(name);
                } else if (name.startsWith('late')) {
                    later(() => {
                        end(name, 'finished');
                        fail(name);
                    });
                } else if (name.startsWith('stuck')) {
                    send('TrackStuckEvent', name, { thresholdMs: 10_000 });
                } else if (!name.startsWith('long')) {
                    later(() => {
                        if (onAir === name) end(name, 'finished');
                    });
                }
            });
        }
    };
    mock.method(shark, 'bestNode', async () => node);

    const player: Player = shark.createPlayer({ guildId: 'guild', voiceChannelId: 'voice', textChannelId: 'text' });
    player.node = node;
    player.setting = { queuePage: null, volume: null, fairQueueRotation: [] };
    player.metadata = {
        channel: { send: async (message: { embeds: { data: { description: string } }[] }) => notices.push(message.embeds[0].data.description) }
    } as never;

    const log = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
    const bot = {
        logger: { child: () => log },
        i18n: { t: (key: string) => key },
        config: {
            bot: { autoLeave: { enabled: false }, voiceStatusEmojis: [], voiceStatusIdleText: '', embedsColors: { error: 'Red' } },
            queuePersistence: { enabled: false }
        }
    };
    const voice = { isVoiceBased: () => true, members: { filter: () => ({ size: 1 }) } };
    const client = {
        guilds: { cache: new Map([['guild', { name: 'Guild', channels: { cache: new Map([['voice', voice]]) } }]]) },
        channels: { cache: new Map() },
        dashboard: { update: async () => {}, destroy: async () => {}, initialize: async () => {} },
        lastPlayedTracks: new Map<string, Track>(),
        lavashark: shark,
        shardReporter: { reportTrackFailure: (failure: { title: string }) => reports.push(failure) }
    };

    const events = [
        new TrackStartEvent(), new TrackEndEvent(), new TrackExceptionEvent(),
        new TrackStuckEvent(), new QueueEndEvent(), new RawEvent()
    ];
    for (const event of events) {
        const execute = event.execute as (...args: unknown[]) => unknown;
        shark.on(event.getEventName(), ((...args: unknown[]) => void execute.call(event, bot, client, ...args)) as never);
    }
    await settle(10);

    const add = (...names: string[]) => {
        for (const name of names) player.queue.add(makeTrack(name));
    };
    const lastPlayed = () => client.lastPlayedTracks.get('guild')?.title;

    return { bot, client, shark, player, add, lastPlayed, started, notices, reports, seeks };
};

describe('track failures and repeat modes', () => {
    afterEach(() => mock.restoreAll());

    it('does not replay a failed track with single repeat', async () => {
        const { player, add, started } = await setup();
        add('bad', 'good-a', 'good-b');
        player.setRepeatMode(RepeatMode.TRACK);
        await player.play();
        await settle();

        assert.deepEqual(started, ['bad', 'good-a', 'good-b']);
    });

    it('drops a failed track from a repeating queue', async () => {
        const { player, add, started } = await setup();
        add('bad', 'good-a', 'good-b');
        player.setRepeatMode(RepeatMode.QUEUE);
        await player.play();
        await settle();

        assert.deepEqual(started.slice(0, 5), ['bad', 'good-a', 'good-b', 'good-a', 'good-b']);
    });

    it('does not replay a stuck track with single repeat', async () => {
        const { player, add, started } = await setup();
        add('stuck', 'good-a');
        player.setRepeatMode(RepeatMode.TRACK);
        await player.play();
        await settle();

        assert.deepEqual(started, ['stuck', 'good-a']);
    });

    it('keeps the track that stopped the queue out of the last played one', async () => {
        const { player, add, lastPlayed, notices } = await setup();
        add('good-a', 'bad-1', 'bad-2', 'bad-3');
        await player.play();
        await settle();

        assert.equal(notices.at(-1), ABORTED);
        assert.equal(lastPlayed(), 'good-a');
    });

    it('starts the count over after the queue ended', async () => {
        const { player, add, started, notices } = await setup();
        add('bad-1', 'bad-2');
        await player.play();
        await settle();

        add('bad-3', 'good-a');
        await player.play();
        await settle();

        assert.ok(!notices.includes(ABORTED));
        assert.deepEqual(started, ['bad-1', 'bad-2', 'bad-3', 'good-a']);
    });
});

describe('an exception that arrives after the end of its track', () => {
    afterEach(() => mock.restoreAll());

    it('names the failed track and keeps it out of the last played one', async () => {
        const { player, add, lastPlayed, reports, notices } = await setup();
        add('good-a', 'late-x');
        await player.play();
        await settle();

        assert.deepEqual(reports.map((report) => report.title), ['late-x']);
        assert.equal(notices.length, 1);
        assert.equal(lastPlayed(), 'good-a');
    });

    it('is reported for the failed track, not for the next one', async () => {
        const { player, add, reports, started } = await setup();
        add('late-x', 'good-a');
        await player.play();
        await settle();

        assert.deepEqual(reports.map((report) => report.title), ['late-x']);
        assert.deepEqual(started, ['late-x', 'good-a']);
    });

    it('counts towards the limit and stops the track that already started', async () => {
        const { player, add, notices } = await setup();
        add('late-1', 'late-2', 'late-3', 'long-a', 'good-b');
        await player.play();
        await settle();

        assert.equal(notices.at(-1), ABORTED);
        assert.deepEqual(
            { current: player.current, queued: player.queue.size, playing: player.playing },
            { current: null, queued: 0, playing: false }
        );
    });

    it('takes the track out of a repeating queue', async () => {
        const { player, add, started } = await setup();
        add('late-x', 'good-a');
        player.setRepeatMode(RepeatMode.QUEUE);
        await player.play();
        await settle();

        assert.deepEqual(started.slice(0, 4), ['late-x', 'good-a', 'good-a', 'good-a']);
    });

    it('turns single repeat off', async () => {
        const { player, add, started, notices } = await setup();
        add('late-x', 'good-a');
        player.setRepeatMode(RepeatMode.TRACK);
        await player.play();
        await settle();

        // Single repeat had started it once more before the exception arrived
        assert.deepEqual(started, ['late-x', 'late-x', 'good-a']);
        assert.ok(!notices.includes(ABORTED));
    });
});

describe('restoring a queue whose first track fails', () => {
    afterEach(() => mock.restoreAll());

    it('does not seek the next track to the saved position', async () => {
        const { bot, client, shark, started, seeks } = await setup();
        mock.method(PlayerSession, 'connect', async () => {});
        mock.method(shark, 'search', async (query: string) => query.includes('gone')
            ? { loadType: 'empty', tracks: [] }
            : { loadType: 'search', tracks: [makeTrack('long-b')] });
        const saved = (title: string) => ({
            track: '', requesterId: 'u', requesterTag: 'u',
            info: { uri: `https://open.spotify.com/track/${title}`, title, author: 'a', identifier: title, length: 600_000 }
        });

        await new QueuePersistence(bot as never).restoreQueue(client as never, {
            guildId: 'guild', voiceChannelId: 'voice', textChannelId: 'text',
            tracks: [saved('gone'), saved('next')], repeatMode: 0, volume: 50, position: 27_000, paused: false
        } as never);

        assert.deepEqual(started, ['long-b']);
        assert.deepEqual(seeks, []);
    });
});

describe('a failed track without an address', () => {
    afterEach(() => mock.restoreAll());

    it('is accepted by the controller', async () => {
        const { player, reports } = await setup();
        player.queue.add(makeTrack('bad', null));
        await player.play();
        await settle();

        assert.equal(reports.length, 1);
        assert.ok(isShardTrackFailureMessage({ type: 'SHARD_TRACK_FAILURE', failure: reports[0] }));
    });
});
