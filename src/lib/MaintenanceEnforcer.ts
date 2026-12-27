import { embeds } from '../embeds/index.js';
import { PlayerSession } from './PlayerSession.js';
import { setBotPresence } from '../utils/functions/setBotPresence.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Logger } from './logger/Logger.js';
import type { Bot } from '../@types/index.js';


/**
 * Brings a shard in line with the maintenance flag of {@link MaintenanceManager}
 */
export class MaintenanceEnforcer {
    readonly #log: Logger;
    readonly #bot: Bot;
    readonly #client: Client;

    constructor(bot: Bot, client: Client) {
        this.#bot = bot;
        this.#client = client;
        this.#log = bot.logger.child('Maintenance');
    }

    /**
     * Set the presence and, when maintenance mode is on, tell every channel with a player,
     * end the playback and drop the persisted queues of this shard, also those without a player.
     * Safe to call repeatedly.
     */
    public async apply(): Promise<void> {
        setBotPresence(this.#bot, this.#client);

        if (!this.#bot.maintenanceManager.isEnabled()) {
            return;
        }

        const players = [...this.#client.lavashark.players.values()];
        await Promise.allSettled(players.map((player) => this.#endPlayback(player)));

        this.#client.queuePersistence.clearQueues(this.#client);
    }

    /**
     * Tell the players' channel about the maintenance and destroy the player.
     * The queue is not kept, like after `/stop`: it would come back hours later at the next restart.
     */
    async #endPlayback(player: Player): Promise<void> {
        const channel = PlayerSession.getNoticeChannel(this.#client, player);
        if (channel) {
            const lng = this.#bot.guildLanguageManager.get(player.guildId);
            await channel.send({ embeds: [embeds.maintenanceStart(this.#bot, lng)] }).catch((error) => {
                this.#log.error('Failed to notify the server', error, { guildId: player.guildId });
            });
        }

        this.#client.queuePersistence.stopPeriodicSave(player.guildId);
        this.#client.queuePersistence.deleteQueue(player.guildId);

        // Clears the voice channel status before leaving; the playerDestroy event removes the dashboard message
        await PlayerSession.destroy(this.#bot, this.#client, player);
    }
}
