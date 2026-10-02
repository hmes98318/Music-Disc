import { Events } from 'discord.js';

import { BaseDiscordEvent } from './base/BaseDiscordEvent.js';

import type { Client, Guild } from 'discord.js';
import type { Bot } from '../../@types/index.js';


/**
 * GuildDelete event handler
 * Ends the session of a guild the bot was removed from and deletes everything stored for it.
 * A temporary outage emits guildUnavailable instead and does not reach this handler,
 * so a guild is never wiped because Discord had a problem.
 */
export class GuildDeleteEvent extends BaseDiscordEvent<Events.GuildDelete> {
    public getEventName(): Events.GuildDelete {
        return Events.GuildDelete;
    }

    public async execute(bot: Bot, client: Client, guild: Guild): Promise<void> {
        bot.logger.discord( bot.shardId, `[guildDelete] Removed from guild "${guild.id}"`);

        // The playerDestroy event stops the periodic queue save and removes the dashboard.
        // The voice channel status stays: the bot has already lost access to the guild.
        await client.lavashark.getPlayer(guild.id)?.destroy();

        try {
            bot.databaseManager?.deleteGuildData(guild.id);
            bot.guildLanguageManager?.evict(guild.id);
            bot.guildVolumeManager?.evict(guild.id);
        } catch (error) {
            bot.logger.error( bot.shardId, `[guildDelete] Failed to delete the data of guild "${guild.id}": ${error}`);
        }
    }
}
