import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { LavaShark } from 'lavashark';

import { PlayerSession } from '../src/lib/PlayerSession.js';


describe('PlayerSession.connect', () => {
    it('gives a new player its node before connecting', async () => {
        const lavashark = new LavaShark({
            nodes: [{ id: 'Node 1', hostname: 'localhost', port: 2333, password: '' }],
            disabledSources: ['SPOTIFY', 'APPLE_MUSIC', 'DEEZER'],
            sendWS: () => {}
        });
        const node = { identifier: 'Node 1' };
        // As when the last lookup is old: the node is pinged first
        lavashark.bestNode = async () => {
            await sleep(10);
            return node as never;
        };
        const player = lavashark.createPlayer({ guildId: '1', voiceChannelId: '2' });
        assert.equal(player.node, undefined);

        await PlayerSession.connect({ lavashark } as never, player);

        assert.equal(player.node, node);
    });
});

describe('PlayerSession.finishQueue', () => {
    it('leaves nothing behind for a track requested while it runs', async () => {
        const done: (() => void)[] = [];
        const pending = () => new Promise<void>((resolve) => done.push(resolve));
        const deleteQueue = mock.fn();
        const bot = {
            config: {
                bot: { autoLeave: { enabled: true, cooldown: 60_000 }, voiceStatusEmojis: ['🎵'], voiceStatusIdleText: '' },
                queuePersistence: { enabled: true }
            }
        };
        const client = {
            channels: { cache: new Map([['voice', { isVoiceBased: () => true, setStatus: pending }]]) },
            queuePersistence: { stopPeriodicSave: () => {}, deleteQueue },
            dashboard: { destroy: pending }
        };
        const player = { guildId: 'guild', voiceChannelId: 'voice', autoLeaveTimeout: undefined as NodeJS.Timeout | undefined };

        const finished = PlayerSession.finishQueue(bot as never, client as never, player as never);

        // Discord has not answered yet: the countdown runs and the saved queue is gone already
        assert.notEqual(player.autoLeaveTimeout, undefined);
        assert.equal(deleteQueue.mock.callCount(), 1);

        // What the start of the next track does
        clearTimeout(player.autoLeaveTimeout);
        player.autoLeaveTimeout = undefined;
        for (const resolve of done) resolve();
        await finished;

        assert.equal(player.autoLeaveTimeout, undefined);
        assert.equal(deleteQueue.mock.callCount(), 1);
    });
});
