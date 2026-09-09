import { Events } from 'discord.js';

import { BaseDiscordEvent } from './base/BaseDiscordEvent.js';

import type { Client, Guild } from 'discord.js';
import type { Bot } from '../../@types/index.js';


/**
 * GuildDelete event handler
 * Ends the session of a guild the bot was removed from.
 * Playlists, radio stations, language and volume are kept, so inviting the bot again restores them.
 * A temporary outage emits guildUnavailable instead and does not reach this handler.
 */
export class GuildDeleteEvent extends BaseDiscordEvent<Events.GuildDelete> {
    public getEventName(): Events.GuildDelete {
        return Events.GuildDelete;
    }

    public async execute(bot: Bot, client: Client, guild: Guild): Promise<void> {
        bot.logger.discord( bot.shardId, `[guildDelete] Removed from guild "${guild.id}"`);

        // The playerDestroy event stops the periodic queue save and removes the dashboard
        await client.lavashark.getPlayer(guild.id)?.destroy();

        // Nothing can be restored for a guild the bot is no longer in
        client.queuePersistence?.deleteQueue(guild.id);
    }
}
