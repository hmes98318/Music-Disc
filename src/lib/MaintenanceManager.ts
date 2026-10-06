import { embeds } from '../embeds/index.js';
import { PlayerSession } from './PlayerSession.js';
import { setBotPresence } from '../utils/functions/setBotPresence.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../@types/index.js';


const SETTING_KEY = 'maintenance';

/**
 * Maintenance mode of the bot.
 *
 * While it is on, every command and player control answers that the bot is under maintenance,
 * the bot shows the maintenance status, and no playback runs.
 *
 * The flag lives in the database so it is shared by the controller process (web dashboard)
 * and every shard, and survives a restart. It is read on every check, like the blacklist.
 */
export class MaintenanceManager {
    readonly #bot: Bot;

    constructor(bot: Bot) {
        this.#bot = bot;
    }

    /**
     * Whether maintenance mode is on. A closed database counts as off.
     */
    public isEnabled(): boolean {
        const db = this.#bot.databaseManager?.getDatabase();
        if (!db) {
            return false;
        }

        try {
            const row = db.prepare('SELECT value FROM bot_settings WHERE key = ?').get(SETTING_KEY) as { value: string } | undefined;
            return row?.value === '1';
        } catch (error) {
            this.#bot.logger.error(this.#bot.shardId, `[MaintenanceManager] Failed to read the maintenance flag: ${error}`);
            return false;
        }
    }

    /**
     * Turn maintenance mode on or off. This only stores the flag, shards bring themselves in line with {@link apply}.
     *
     * @returns `false` when the flag could not be stored
     */
    public setEnabled(enabled: boolean): boolean {
        try {
            this.#bot.databaseManager?.executeTransaction((db, value: string) => {
                db.prepare('INSERT OR REPLACE INTO bot_settings (key, value) VALUES (?, ?)').run(SETTING_KEY, value);
            }, enabled ? '1' : '0');
            return this.isEnabled() === enabled;
        } catch (error) {
            this.#bot.logger.error(this.#bot.shardId, `[MaintenanceManager] Failed to store the maintenance flag: ${error}`);
            return false;
        }
    }

    /**
     * Bring this shard in line with the stored flag: set the presence and,
     * when maintenance mode is on, tell every channel with a player and end the playback,
     * and drop the persisted queues of this shard, also those without a player.
     * Safe to call repeatedly.
     */
    public async apply(client: Client): Promise<void> {
        setBotPresence(this.#bot, client);

        if (!this.isEnabled()) {
            return;
        }

        const players = [...client.lavashark.players.values()];
        await Promise.allSettled(players.map((player) => this.#endPlayback(client, player)));

        client.queuePersistence?.clearQueues(client);
    }

    /**
     * Tell the players' channel about the maintenance and destroy the player.
     * The queue is not kept, like after `/stop`: it would come back hours later at the next restart.
     */
    async #endPlayback(client: Client, player: Player): Promise<void> {
        const channel = player.metadata?.channel ?? (player.textChannelId ? client.channels.cache.get(player.textChannelId) : undefined);
        if (channel && 'send' in channel) {
            const lng = this.#bot.guildLanguageManager?.get(player.guildId);
            await channel.send({ embeds: [embeds.maintenanceStart(this.#bot, lng)] }).catch((error) => {
                this.#bot.logger.error(this.#bot.shardId, `[MaintenanceManager] Failed to notify guild "${player.guildId}": ${error}`);
            });
        }

        client.queuePersistence?.stopPeriodicSave(player.guildId);
        client.queuePersistence?.deleteQueue(player.guildId);

        // Clears the voice channel status before leaving; the playerDestroy event removes the dashboard message
        await PlayerSession.destroy(this.#bot, client, player);
    }
}
