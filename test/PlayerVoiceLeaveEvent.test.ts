import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { PlayerVoiceLeaveEvent } from '../src/events/lavashark/PlayerVoiceLeaveEvent.js';


describe('PlayerVoiceLeaveEvent', () => {
    it('destroys the player and forgets its saved queue', async () => {
        const queuePersistence = { stopPeriodicSave: mock.fn(), deleteQueue: mock.fn() };
        const player = { guildId: 'guild', voiceChannelId: 'voice', destroy: mock.fn() };
        const bot = {
            logger: { child: () => ({ info: () => {} }) },
            config: { bot: { voiceStatusEmojis: [], voiceStatusIdleText: '' }, queuePersistence: { enabled: true } }
        };

        await new PlayerVoiceLeaveEvent().execute(bot as never, { queuePersistence } as never, player as never);

        assert.deepEqual(queuePersistence.deleteQueue.mock.calls.map((call) => call.arguments), [['guild']]);
        assert.equal(player.destroy.mock.callCount(), 1);
    });
});
