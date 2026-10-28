import type { Bot, GuildVolumeTableRow } from '../@types/index.js';

import type { Logger } from './logger/Logger.js';


export class GuildVolumeManager {
    readonly #log: Logger;
    private readonly bot: Bot;
    private readonly guildVolumes: Map<string, number> = new Map();
    private readonly defaultVolume: number;

    constructor(bot: Bot) {
        this.bot = bot;
        this.#log = bot.logger.child('Volume');
        this.defaultVolume = bot.config.bot.volume.default;
    }

    public initialize(): void {
        try {
            const db = this.bot.databaseManager?.getDatabase();
            if (!db) {
                this.#log.error('Database is not initialized');
                return;
            }

            const rows = db
                .prepare('SELECT guild_id, volume FROM guild_volumes')
                .all() as GuildVolumeTableRow[];
            for (const row of rows) {
                this.guildVolumes.set(row.guild_id, row.volume);
            }

            this.#log.info('Loaded server volumes', { count: this.guildVolumes.size });
        } catch (error) {
            this.#log.error('Failed to initialize', error);
        }
    }

    public get(guildId: string): number {
        return this.guildVolumes.get(guildId) ?? this.defaultVolume;
    }

    public set(guildId: string, volume: number): void {
        try {
            if (!this.bot.databaseManager?.getDatabase()) {
                this.#log.error('Database is not initialized');
                return;
            }

            this.bot.databaseManager.executeTransaction((db, id: string, value: number) => {
                db.prepare(
                    'INSERT OR REPLACE INTO guild_volumes (guild_id, volume) VALUES (?, ?)'
                ).run(id, value);
            }, guildId, volume);
            this.guildVolumes.set(guildId, volume);
        } catch (error) {
            this.#log.error('Failed to set the volume', error, { guildId });
        }
    }

    /**
     * Drop the cached volume of a guild. The stored row is removed by `DatabaseManager.deleteGuildData`.
     */
    public evict(guildId: string): void {
        this.guildVolumes.delete(guildId);
    }

    public close(): void {
        this.guildVolumes.clear();
    }
}

