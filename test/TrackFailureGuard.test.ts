import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { createRequire } from 'node:module';
import { LavaShark } from 'lavashark';

import { PlayerSession } from '../src/lib/PlayerSession.js';
import { TrackFailureGuard } from '../src/lib/TrackFailureGuard.js';

import type { Player } from 'lavashark';


// The package does not export these two, but the handling relies on how they behave
const require = createRequire(import.meta.url);
const Node = require('../node_modules/lavashark/dist/src/lib/Node.js').default;
const UnresolvedTrack = require('../node_modules/lavashark/dist/src/lib/queue/UnresolvedTrack.js').default;


const fakePlayer = () => ({
    guildId: 'guild',
    playlistLoad: new AbortController() as AbortController | undefined,
    queue: { tracks: ['a', 'b'], clear() { this.tracks = []; } },
    setRepeatMode: () => {}
}) as unknown as Player;

const end = (player: Player) => TrackFailureGuard.ended(player, {} as never, undefined);

/** One track that starts, fails and ends */
const fail = (player: Player) => {
    TrackFailureGuard.started(player);
    const outcome = TrackFailureGuard.record(player, 'exception');
    end(player);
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
        assert.equal(end(player), false);

        assert.equal(fail(player), 'skipped');
    });

    it('counts one play of a track once', () => {
        const player = fakePlayer();
        TrackFailureGuard.started(player);

        assert.equal(TrackFailureGuard.record(player, 'stuck'), 'skipped');
        assert.equal(TrackFailureGuard.record(player, 'exception'), null);
        assert.equal(end(player), true);
    });

    it('counts every track that cannot be resolved', () => {
        const player = fakePlayer();

        assert.deepEqual(
            [1, 2, 3].map(() => TrackFailureGuard.record(player, 'resolve')),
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
            TrackFailureGuard.record(player, 'resolve');
        });

        await start(player, shark);
        await new Promise((resolve) => setTimeout(resolve, 100));
        return { failed, queued: player.queue.size, queueEnds };
    };

    it('stops play() at the limit, without reporting the end of the queue', async () => {
        assert.deepEqual(await run((player) => player.play()), { failed: TrackFailureGuard.LIMIT, queued: 0, queueEnds: 0 });
    });

    it('stops the change of tracks at the limit', async () => {
        const result = await run((player, shark) => {
            const context = { lavashark: shark, pollTrack: Node.prototype.pollTrack };
            return context.pollTrack(player as never);
        });

        assert.deepEqual(result, { failed: TrackFailureGuard.LIMIT, queued: 0, queueEnds: 1 });
    });
});

describe('TrackFailureGuard.report', () => {
    afterEach(() => mock.restoreAll());

    /** Report a failure and return whether the queue was cleaned up, and what the channel was told */
    const report = async (kind: 'exception' | 'resolve', outcome: 'skipped' | 'aborted', queued: number) => {
        const finish = mock.method(PlayerSession, 'finishQueue', async () => {});
        const send = mock.fn(async (_message: unknown) => {});
        const player = {
            guildId: 'guild', playing: false, queue: { tracks: Array(queued) },
            metadata: { channel: { send } }
        };
        const log = { warn: () => {}, error: () => {} };
        const bot = { logger: { child: () => log }, i18n: { t: (key: string) => key }, config: { bot: { embedsColors: { error: 'Red' } } } };
        const client = { guilds: { cache: new Map() } };

        await TrackFailureGuard.report(bot as never, client as never, player as never,
            { title: 't', uri: 'u', source: 's' }, { kind, severity: null, message: 'm' }, outcome);

        return { finished: finish.mock.callCount(), told: send.mock.callCount() };
    };

    it('leaves the queue alone while there is a next track', async () => {
        assert.deepEqual(await report('resolve', 'skipped', 1), { finished: 0, told: 1 });
        mock.restoreAll();
        assert.deepEqual(await report('exception', 'skipped', 0), { finished: 0, told: 1 });
    });

    it('cleans up when the playback was ended', async () => {
        assert.deepEqual(await report('exception', 'aborted', 0), { finished: 1, told: 1 });
    });

    it('cleans up after the last track that cannot be resolved', async () => {
        assert.deepEqual(await report('resolve', 'skipped', 0), { finished: 1, told: 1 });
    });
});
