import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { createRequire } from 'node:module';
import { LavaShark } from 'lavashark';

import { TrackFailureGuard } from '../src/lib/TrackFailureGuard.js';

import type { Player, Track } from 'lavashark';


// The package does not export it, but the handling relies on how it behaves
const require = createRequire(import.meta.url);
const UnresolvedTrack = require('../node_modules/lavashark/dist/src/lib/queue/UnresolvedTrack.js').default;


const fakePlayer = () => ({
    guildId: 'guild',
    playlistLoad: new AbortController() as AbortController | undefined,
    queue: { tracks: ['a', 'b'], clear() { this.tracks = []; } },
    setRepeatMode: () => {}
}) as unknown as Player;

const track = () => ({}) as Track;

const end = (player: Player, ended: Track) => TrackFailureGuard.ended(player, ended, undefined);

/** One track that starts, fails and ends */
const fail = (player: Player) => {
    const failing = track();
    TrackFailureGuard.started(player);
    const outcome = TrackFailureGuard.record(player, failing);
    end(player, failing);
    return outcome;
};

describe('TrackFailureGuard', () => {
    it('empties the queue and stops the playlist load at the limit', () => {
        const player = fakePlayer();
        const load = player.playlistLoad;

        assert.deepEqual([fail(player), fail(player)], ['skipped', 'skipped']);
        assert.equal(player.queue.tracks.length, 2);
        assert.equal(fail(player), 'aborted');
        assert.equal(player.queue.tracks.length, 0);
        assert.equal(load?.signal.aborted, true);
    });

    it('starts the count over after a track that did not fail', () => {
        const player = fakePlayer();
        fail(player);
        fail(player);

        TrackFailureGuard.started(player);
        assert.equal(end(player, track()), false);

        assert.equal(fail(player), 'skipped');
    });

    it('counts one play of a track once', () => {
        const player = fakePlayer();
        const stuck = track();
        TrackFailureGuard.started(player);

        assert.equal(TrackFailureGuard.record(player, stuck), 'skipped');
        assert.equal(TrackFailureGuard.record(player, stuck), null);
        assert.equal(end(player, stuck), true);
    });

    it('counts every track that cannot be resolved', () => {
        const player = fakePlayer();

        assert.deepEqual(
            [1, 2, 3].map(() => TrackFailureGuard.recordUnresolved(player)),
            ['skipped', 'skipped', 'aborted']
        );
    });
});

describe('unresolved tracks in LavaShark', () => {
    afterEach(() => mock.restoreAll());

    /** Twenty tracks that match nothing, started by one of the two paths of LavaShark */
    const run = async (start: (player: Player, shark: LavaShark) => Promise<unknown>) => {
        const node = { rest: { updatePlayer: async () => {} } };
        const shark = new LavaShark({ nodes: [{ id: 'n', hostname: '127.0.0.1', port: 1, password: 'x' }], sendWS: () => {} });
        mock.method(shark, 'search', async () => ({ loadType: 'empty', tracks: [] }));
        mock.method(shark, 'bestNode', async () => node);

        const player = shark.createPlayer({ guildId: 'guild', voiceChannelId: 'voice' });
        player.node = node as never;
        for (let i = 0; i < 20; i++) player.queue.add(new UnresolvedTrack(shark, `t${i}`, 'a', 0, `u${i}`) as never);

        let failed = 0;
        let queueEnds = 0;
        shark.on('queueEnd', () => queueEnds++);
        shark.on('trackException', () => {
            failed++;
            TrackFailureGuard.recordUnresolved(player);
        });

        await start(player, shark);
        await new Promise((resolve) => setTimeout(resolve, 100));
        return { failed, queued: player.queue.size, queueEnds };
    };

    it('stops play() at the limit and reports the end of the queue', async () => {
        assert.deepEqual(await run((player) => player.play()), { failed: TrackFailureGuard.LIMIT, queued: 0, queueEnds: 1 });
    });

    it('stops the change of tracks at the limit', async () => {
        const result = await run(async (player) => {
            player.current = { encoded: 'ended' } as Track;
            player.handleTrackEnd('finished' as never);
        });

        assert.deepEqual(result, { failed: TrackFailureGuard.LIMIT, queued: 0, queueEnds: 1 });
    });
});

describe('TrackFailureGuard.report', () => {
    /** Report a failure and return what the channel was told */
    const report = async (outcome: 'skipped' | 'aborted') => {
        const send = mock.fn(async (_message: { embeds: { data: { description: string } }[] }) => {});
        const player = { guildId: 'guild', metadata: { channel: { send } } };
        const log = { warn: () => {}, error: () => {} };
        const bot = { guildLanguageManager: { get: () => undefined }, logger: { child: () => log }, i18n: { t: (key: string) => key }, config: { bot: { embedsColors: { error: 'Red' } } } };
        const client = { guilds: { cache: new Map() }, shardReporter: { reportTrackFailure: () => {} } };

        await TrackFailureGuard.report(bot as never, client as never, player as never,
            { title: 't', uri: 'u', source: 's' }, { kind: 'exception', severity: null, message: 'm' }, outcome);

        return send.mock.calls.map((call) => call.arguments[0].embeds[0].data.description);
    };

    it('tells whether the track was skipped or the playback was ended', async () => {
        assert.deepEqual(await report('skipped'), ['events:MESSAGE_TRACK_FAILED']);
        assert.deepEqual(await report('aborted'), ['events:MESSAGE_TRACK_FAILURES_ABORTED']);
    });
});
