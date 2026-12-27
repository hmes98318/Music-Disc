import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import { LavaShark, Track } from 'lavashark';

import { DatabaseManager } from '../src/lib/DatabaseManager.js';
import { QueuePersistence } from '../src/lib/QueuePersistence.js';


const makeTrack = (name: string, isStream: boolean = false) => new Track({
    encoded: name,
    info: {
        identifier: name, title: name, author: 'a', length: isStream ? Number.MAX_SAFE_INTEGER : 600_000, position: 0,
        isSeekable: !isStream, isStream, uri: `http://test/${name}`, sourceName: 'http'
    }
} as never);

describe('QueuePersistence.restoreQueue', () => {
    afterEach(() => mock.restoreAll());

    /** A saved track; without an encoded string it is matched when its turn comes */
    const saved = (name: string, encoded: string = name) => ({
        track: encoded, requesterId: 'u', requesterTag: 'u',
        info: { uri: `https://open.spotify.com/track/${name}`, title: name, author: 'a', identifier: name, length: 600_000 }
    });

    /** How many times the node had been asked to play when the volume was set */
    let volumeSetAfter: number[] = [];

    /** Restore a queue saved at 0:27 and return what the node was asked to play */
    const restore = async (tracks: ReturnType<typeof saved>[], paused: boolean = false) => {
        volumeSetAfter = [];
        const shark = new LavaShark({ nodes: [{ id: 'n', hostname: '127.0.0.1', port: 1, password: 'x' }], sendWS: () => {} });
        const updatePlayer = mock.fn(async (_guild: string, _options: { track?: { encoded: string }; position?: number; paused?: boolean }) => {});
        const node = { identifier: 'n', rest: { updatePlayer } };
        mock.method(shark, 'bestNode', async () => node);
        mock.method(shark, 'decodeTracks', async (encoded: string[]) => encoded.map((name) => makeTrack(name, name === 'live')));
        mock.method(shark, 'search', async (query: string) => query.includes('gone')
            ? { loadType: 'empty', tracks: [] }
            : { loadType: 'search', tracks: [makeTrack('found')] });

        const player = shark.createPlayer({ guildId: 'guild', voiceChannelId: 'voice' });
        mock.method(player, 'connect', async () => {});
        mock.method(player, 'setVolume', async () => {
            volumeSetAfter.push(updatePlayer.mock.callCount());
        });

        const channel = { isVoiceBased: () => true, members: { filter: () => ({ size: 1 }) } };
        const guild = { channels: { cache: new Map([['voice', channel]]) } };
        const client = { shutdown: { isActive: false }, guilds: { cache: new Map([['guild', guild]]) }, lavashark: shark };
        const log = { debug: () => {}, info: () => {}, warn: () => {}, error: (_message: string, error: unknown) => { throw error; } };

        await new QueuePersistence({ logger: { child: () => log } } as never).restoreQueue(client as never, {
            guildId: 'guild', voiceChannelId: 'voice', textChannelId: 'text', tracks,
            repeatMode: 0, volume: 50, position: 27_000, paused
        } as never);

        return updatePlayer.mock.calls.map(({ arguments: [, options] }) => ({
            track: options.track?.encoded, position: options.position, paused: options.paused ?? false
        }));
    };

    it('starts the first track at the saved position', async () => {
        assert.deepEqual(await restore([saved('first'), saved('next')]), [{ track: 'first', position: 27_000, paused: false }]);
    });

    it('sets the saved volume before playback starts', async () => {
        await restore([saved('first')]);

        assert.deepEqual(volumeSetAfter, [0]);
    });

    it('starts a paused queue paused', async () => {
        assert.deepEqual(await restore([saved('first')], true), [{ track: 'first', position: 27_000, paused: true }]);
    });

    it('gives a live stream no position', async () => {
        assert.deepEqual(await restore([saved('live')]), [{ track: 'live', position: 0, paused: false }]);
    });

    it('does not start the next track at the position of one that cannot be resolved', async () => {
        assert.deepEqual(await restore([saved('gone', ''), saved('next')]), [{ track: 'next', position: 0, paused: false }]);
    });
});

describe('QueuePersistence.loadQueues', () => {
    const track = {
        track: 'encoded', requesterId: 'u', requesterTag: 'u',
        info: { uri: 'http://test/t', title: 't', author: 'a', identifier: 't', length: 600_000 }
    };

    for (const [name, tracks] of [
        ['is not a list', { track }],
        ['has a track without its details', [track, { track: 'encoded', requesterId: 'u', requesterTag: 'u' }]],
        ['has a detail of another type', [{ ...track, info: { ...track.info, length: '10:00' } }]]
    ] as const) {
        it(`drops a saved queue whose track list ${name}, and loads the others`, () => {
            const dir = mkdtempSync(join(tmpdir(), 'queues-'));
            const quiet = { info: () => {}, error: () => {} };
            const bot = {
                config: { database: { path: join(dir, 'database.db') }, queuePersistence: { enabled: true } },
                logger: { child: () => quiet },
                databaseManager: undefined as DatabaseManager | undefined
            };
            const database = new DatabaseManager(bot as never);
            bot.databaseManager = database;

            try {
                database.initialize();
                const db = database.getDatabase();
                for (const [guild, list] of [['broken', tracks], ['whole', [track]]] as const) {
                    db.prepare('INSERT INTO queues VALUES (?, ?, ?, ?)').run(guild, 'voice', 'text', JSON.stringify(list));
                    db.prepare('INSERT INTO queue_playback VALUES (?, 50, 0, 0, 0)').run(guild);
                }

                const loaded = new QueuePersistence(bot as never).loadQueues({} as never);

                assert.deepEqual(loaded.map((queue) => queue.guildId), ['whole']);
                assert.deepEqual(db.prepare('SELECT guild_id FROM queues').pluck().all(), ['whole']);
            }
            finally {
                database.close();
                rmSync(dir, { recursive: true, force: true });
            }
        });
    }
});
