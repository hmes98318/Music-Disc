import type { Client } from 'discord.js';
import type { Bot } from '../../@types/index.js';


/**
 * Set the status and activity of the bot.
 * The status is the maintenance one while maintenance mode is on.
 */
export function setBotPresence(bot: Bot, client: Client): void {
    const { activity, status } = bot.config.bot;

    client.user?.setPresence({
        status: bot.maintenanceManager?.isEnabled() ? status.maintenance : status.online,
        activities: [{
            name: activity.name,
            type: activity.type,
            state: activity.state,
            url: activity.url,
        }],
    });
}
