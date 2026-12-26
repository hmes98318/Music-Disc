import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { PlayerSession } from '../src/lib/PlayerSession.js';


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

describe('PlayerSession.cancelAutoLeave', () => {
    it('stops the countdown to leave', (test) => {
        test.mock.timers.enable({ apis: ['setTimeout'] });
        const leave = mock.fn();
        const player = { autoLeaveTimeout: setTimeout(leave, 5000) as NodeJS.Timeout | undefined };

        PlayerSession.cancelAutoLeave(player as never);
        test.mock.timers.tick(5000);

        assert.equal(leave.mock.callCount(), 0);
        assert.equal(player.autoLeaveTimeout, undefined);
    });
});
