import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { PlaylistSession } from '../../lib/PlaylistSession.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * PlayerDestroy event handler
 * Logs when a player is destroyed and cleans up dashboard
 */
export class PlayerDestroyEvent extends BaseLavaSharkEvent<'playerDestroy'> {
    public getEventName(): 'playerDestroy' {
        return 'playerDestroy';
    }

    public async execute(bot: Bot, client: Client, player: Player): Promise<void> {
        // Stop queueing the rest of a playlist that is still loading
        PlaylistSession.cancel(player);

        // Clear any pending timeouts
        if (player.autoLeaveTimeout) {
            clearTimeout(player.autoLeaveTimeout);
            player.autoLeaveTimeout = undefined;
        }
        if (player.leaveTimeout) {
            clearTimeout(player.leaveTimeout);
            player.leaveTimeout = undefined;
        }

        bot.logger.lavashark( bot.shardId, `[playerDestroy] Player destroyed in guild "${player.guildId}"`);

        // Stop periodic queue persistence save
        if (bot.config.queuePersistence.enabled && client.queuePersistence) {
            client.queuePersistence.stopPeriodicSave(player.guildId);
        }

        // The voice channel status is not cleared here: the player has already left the
        // channel, where Discord refuses the change. PlayerSession.destroy clears it before leaving.

        // Clean up dashboard message: the session is over and nothing will
        // update it anymore, so delete it instead of leaving a stale message
        if (player.dashboardMsg) {
            await player.dashboardMsg.delete().catch(() => {});
            player.dashboardMsg = null;
        }
    }
}
