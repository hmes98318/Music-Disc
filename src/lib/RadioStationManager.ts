import type { Bot, RadioStationTableRow } from '../@types/index.js';


export const RADIO_STATION_LIMIT = 500;
export const RADIO_NAME_MAX_LENGTH = 100;

export interface RadioStation {
    id: number;
    guildId: string;
    name: string;
    url: string;
    /** User who added the station */
    createdBy: string;
    createdAt: number;
}

export interface RadioStationInput {
    name: string;
    url: string;
}

/**
 * Outcome of adding a single station
 */
export type AddRadioStationResult = 'ADDED' | 'DUPLICATE' | 'LIMIT' | 'FAILED';

/**
 * Outcome of adding several stations: how many were stored and why the others were not
 */
export interface AddRadioStationsResult {
    added: number;
    /** A station with the same name (case-insensitive) already exists, or repeats in the input */
    duplicate: number;
    /** The guild already holds {@link RADIO_STATION_LIMIT} stations */
    overLimit: number;
}

/**
 * Strip case, whitespace and punctuation so `Lo-Fi Radio` matches `lofi radio`
 */
const normalizeSearchTerm = (value: string): string =>
    value.toLowerCase().replace(/['’`\s_-]/g, '');

/**
 * Radio stations saved per guild. Reads go straight to the database, there is no cache.
 */
export class RadioStationManager {
    private readonly bot: Bot;

    constructor(bot: Bot) {
        this.bot = bot;
    }

    /**
     * Add one station
     *
     * @param userId - The user who adds the station
     */
    public add(guildId: string, name: string, url: string, userId: string): AddRadioStationResult {
        const result = this.addMany(guildId, [{ name, url }], userId);
        if (!result) return 'FAILED';

        if (result.added > 0) return 'ADDED';
        return result.duplicate > 0 ? 'DUPLICATE' : 'LIMIT';
    }

    /**
     * Add stations in one transaction, skipping duplicates and anything over the guild limit
     *
     * @param userId - The user who adds the stations
     * @returns The counts, or `null` when the database failed
     */
    public addMany(guildId: string, stations: RadioStationInput[], userId: string): AddRadioStationsResult | null {
        try {
            const result = this.bot.databaseManager?.executeTransaction((db) => {
                const { count } = db
                    .prepare('SELECT COUNT(*) AS count FROM radio_stations WHERE guild_id = ?')
                    .get(guildId) as { count: number };
                const insert = db.prepare(`
                    INSERT OR IGNORE INTO radio_stations (guild_id, name, url, created_by, created_at)
                    VALUES (?, ?, ?, ?, ?)
                `);

                const outcome: AddRadioStationsResult = { added: 0, duplicate: 0, overLimit: 0 };
                for (const station of stations) {
                    if (count + outcome.added >= RADIO_STATION_LIMIT) {
                        outcome.overLimit++;
                    } else if (insert.run(guildId, station.name, station.url, userId, Date.now()).changes > 0) {
                        outcome.added++;
                    } else {
                        outcome.duplicate++;
                    }
                }

                return outcome;
            });

            return result ?? null;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[RadioStationManager] Error adding stations: ${error}`);
            return null;
        }
    }

    /**
     * Find the station best matching a query: an exact match after normalization wins,
     * otherwise the first station whose name contains the query
     */
    public find(guildId: string, query: string): RadioStation | null {
        const normalizedQuery = normalizeSearchTerm(query);
        if (!normalizedQuery) return null;

        const stations = this.list(guildId);

        return stations.find((station) => normalizeSearchTerm(station.name) === normalizedQuery)
            ?? stations.find((station) => normalizeSearchTerm(station.name).includes(normalizedQuery))
            ?? null;
    }

    /**
     * List the guild's stations ordered by name
     */
    public list(guildId: string): RadioStation[] {
        const db = this.bot.databaseManager?.getDatabase();
        if (!db) return [];

        try {
            const rows = db.prepare(`
                SELECT id, guild_id, name, url, created_by, created_at
                FROM radio_stations
                WHERE guild_id = ?
                ORDER BY name
            `).all(guildId) as RadioStationTableRow[];

            return rows.map((row) => ({
                id: row.id,
                guildId: row.guild_id,
                name: row.name,
                url: row.url,
                createdBy: row.created_by,
                createdAt: row.created_at,
            }));
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[RadioStationManager] Error listing stations: ${error}`);
            return [];
        }
    }

    /**
     * Remove the station with exactly this name (case-insensitive)
     *
     * @returns Whether a station was removed
     */
    public remove(guildId: string, name: string): boolean {
        const db = this.bot.databaseManager?.getDatabase();
        if (!db) return false;

        try {
            return db
                .prepare('DELETE FROM radio_stations WHERE guild_id = ? AND name = ?')
                .run(guildId, name)
                .changes > 0;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[RadioStationManager] Error removing station ${name}: ${error}`);
            return false;
        }
    }
}
