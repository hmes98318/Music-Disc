import type { Bot, GuildLanguageTableRow } from '../@types/index.js';

import type { Logger } from './logger/Logger.js';


export class GuildLanguageManager {
    readonly #log: Logger;
    private readonly bot: Bot;
    private readonly guildLanguages: Map<string, string> = new Map();
    private readonly defaultLocale: string;

    constructor(bot: Bot) {
        this.bot = bot;
        this.#log = bot.logger.child('Language');
        this.defaultLocale = bot.config.bot.i18n.defaultLocale;
    }

    public initialize(): void {
        try {
            const db = this.bot.databaseManager?.getDatabase();
            if (!db) {
                this.#log.error('Database is not initialized');
                return;
            }

            const rows = db
                .prepare('SELECT guild_id, language FROM guild_languages')
                .all() as GuildLanguageTableRow[];
            for (const row of rows) {
                this.guildLanguages.set(row.guild_id, row.language);
            }

            this.#log.info('Loaded server languages', { count: this.guildLanguages.size });
        } catch (error) {
            this.#log.error('Failed to initialize', error);
        }
    }

    public get(guildId: string): string {
        return this.guildLanguages.get(guildId) ?? this.defaultLocale;
    }

    public set(guildId: string, language: string): void {
        try {
            if (!this.bot.databaseManager?.getDatabase()) {
                this.#log.error('Database is not initialized');
                return;
            }

            this.bot.databaseManager.executeTransaction((db, id: string, locale: string) => {
                db.prepare(
                    'INSERT OR REPLACE INTO guild_languages (guild_id, language) VALUES (?, ?)'
                ).run(id, locale);
            }, guildId, language);
            this.guildLanguages.set(guildId, language);
        } catch (error) {
            this.#log.error('Failed to set the language', error, { guildId });
        }
    }

    /**
     * Drop the cached language of a guild. The stored row is removed by `DatabaseManager.deleteGuildData`.
     */
    public evict(guildId: string): void {
        this.guildLanguages.delete(guildId);
    }

    public close(): void {
        this.guildLanguages.clear();
    }
}

