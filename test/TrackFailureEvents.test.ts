import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, describe, it, mock } from 'node:test';
import { LavaShark, RepeatMode, RESTError, Track } from 'lavashark';

import { QueueEndEvent } from '../src/events/lavashark/QueueEndEvent.js';
import { TrackEndEvent } from '../src/events/lavashark/TrackEndEvent.js';
import { TrackExceptionEvent } from '../src/events/lavashark/TrackExceptionEvent.js';
import { TrackStartEvent } from '../src/events/lavashark/TrackStartEvent.js';
import { TrackStuckEvent } from '../src/events/lavashark/TrackStuckEvent.js';
import { isShardTrackFailureMessage } from '../src/lib/shard/ShardMessages.js';

import type { Player } from 'lavashark';


// The package does not export it; the messages of Lavalink are fed to the real handlers of LavaShark
const require = createRequire(import.meta.url);
const Node = require('../node_modules/lavashark/dist/src/lib/Node.js').default;

const ABORTED = 'events:MESSAGE_TRACK_FAILURES_ABORTED';

// The fake node reports on immediates, not timers, so that the order of events and the
// number of rounds a test has to wait for do not depend on how busy the machine is
const later = (run: () => void) => setImmediate(run);

/** Wait for the player and the fake node to run out of work: no test needs half as many rounds */
const settle = async () => {
    for (let round = 0; round < 100; round++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
};

const makeTrack = (name: string, uri: string | null = `http://test/${name}`) => new Track({
    encoded: name,
    info: {
        identifier: name, title: name, author: 'a', length: 600_000, position: 0,
        isSeekable: true, isStream: false, uri: uri as string, sourceName: 'http'
    }
} as never);

/**
 * A guild player on a fake Lavalink. The name of a track decides what happens to it:
 * `refused` is not accepted, `bad` raises an exception, `late` raises it after the end,
 * `stuck` sends no audio, `long` keeps playing and any other one finishes.
 */
const setup = async () => {
    const started: string[] = [];
    const notices: string[] = [];
    const reports: { title: string }[] = [];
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
        updatePlayer: async (_guild: string, options: { track?: { encoded: string | null } }) => {
            const track = options.track;
            if (!track) return;

            const name = track.encoded;
            if (name === null) {
                const stopped = onAir;
                if (stopped) later(() => end(stopped, 'stopped'));
                return;
            }
            if (name.startsWith('refused')) {
                throw new RESTError(400, '/players', 'Track cannot be played');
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
                    end(name, 'loadFailed');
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
        guildLanguageManager: { get: () => undefined },
        guildVolumeManager: { get: () => undefined },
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
        new TrackStuckEvent(), new QueueEndEvent()
    ];
    for (const event of events) {
        const execute = event.execute as (...args: unknown[]) => unknown;
        shark.on(event.getEventName(), ((...args: unknown[]) => void execute.call(event, bot, client, ...args)) as never);
    }
    await settle();

    const add = (...names: string[]) => {
        for (const name of names) player.queue.add(makeTrack(name));
    };
    const lastPlayed = () => client.lastPlayedTracks.get('guild')?.title;

    return { player, add, lastPlayed, started, notices, reports };
};

describe('track failures and repeat modes', () => {
    afterEach(() => mock.restoreAll());

    it('does not replay a failed track with single repeat, which stays on for the next one', async () => {
        const { player, add, started } = await setup();
        add('bad', 'good-a', 'good-b');
        player.setRepeatMode(RepeatMode.TRACK);
        await player.play();
        await settle();

        assert.deepEqual(started.slice(0, 4), ['bad', 'good-a', 'good-a', 'good-a']);
        assert.equal(player.repeatMode, RepeatMode.TRACK);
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

        assert.deepEqual(started.slice(0, 3), ['stuck', 'good-a', 'good-a']);
        assert.equal(player.repeatMode, RepeatMode.TRACK);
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

describe('a track Lavalink refuses to play', () => {
    afterEach(() => mock.restoreAll());

    it('is reported and the next one plays', async () => {
        const { player, add, started, reports, lastPlayed } = await setup();
        add('refused', 'good-a');
        await player.play();
        await settle();

        assert.deepEqual(reports.map((report) => report.title), ['refused']);
        assert.deepEqual(started, ['good-a']);
        assert.equal(lastPlayed(), 'good-a');
    });

    it('counts towards the limit, although none of them started', async () => {
        const { player, add, started, notices } = await setup();
        add('refused-1', 'refused-2', 'refused-3', 'good-a');
        await player.play();
        await settle();

        assert.equal(notices.at(-1), ABORTED);
        assert.deepEqual({ started, queued: player.queue.size }, { started: [], queued: 0 });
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
