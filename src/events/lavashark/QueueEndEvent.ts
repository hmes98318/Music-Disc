import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { PlayerSession } from '../../lib/PlayerSession.js';
import { TrackFailureGuard } from '../../lib/TrackFailureGuard.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * QueueEnd event handler
 * Handles auto-leave, dashboard cleanup, and queue persistence when queue ends
 */
export class QueueEndEvent extends BaseLavaSharkEvent<'queueEnd'> {
    public getEventName(): 'queueEnd' {
        return 'queueEnd';
    }

    public async execute(bot: Bot, client: Client, player: Player): Promise<void> {
        TrackFailureGuard.reset(player);
        await PlayerSession.finishQueue(bot, client, player);
    }
}
