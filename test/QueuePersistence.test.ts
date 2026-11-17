import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { PlayerSession } from '../src/lib/PlayerSession.js';
import { QueuePersistence } from '../src/lib/QueuePersistence.js';


describe('QueuePersistence.restoreQueue', () => {
    afterEach(() => mock.restoreAll());

    /** Restore a saved position onto a player that already plays the given track */
    const restore = async (isStream: boolean) => {
        const seek = mock.fn(async (_position: number) => {});
        const player = {
            current: { isStream },
            playing: true,
            paused: false,
            setting: { volume: null },
            queue: { add: () => {}, tracks: [] },
            setRepeatMode: () => {},
            setVolume: async () => {},
            seek
        };
        const channel = { isVoiceBased: () => true, members: { filter: () => ({ size: 1 }) } };
        const guild = { channels: { cache: new Map([['voice', channel]]) } };
        const client = {
            guilds: { cache: new Map([['guild', guild]]) },
            lavashark: { players: new Map([['guild', player]]) }
        };
        const log = { debug: () => {}, info: () => {}, warn: () => {}, error: (_message: string, error: unknown) => { throw error; } };
        mock.method(PlayerSession, 'connect', async () => {});

        await new QueuePersistence({ logger: { child: () => log } } as never).restoreQueue(client as never, {
            guildId: 'guild', voiceChannelId: 'voice', textChannelId: 'text', tracks: [],
            repeatMode: 0, volume: 50, position: 27_000, paused: false
        } as never);

        return seek.mock.calls.map((call) => call.arguments[0]);
    };

    it('seeks a track to the saved position', async () => {
        assert.deepEqual(await restore(false), [27_000]);
    });

    it('does not seek a live stream, which has no position', async () => {
        assert.deepEqual(await restore(true), []);
    });
});
