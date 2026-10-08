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
 * Outcome of adding a single station.
 * `name` is the name the station is stored under: the requested one, or with a number
 * appended when the guild already has a station of that name (`name-2`, `name-3`, ...).
 * For `DUPLICATE` it is the name of the station that already uses the URL.
 */
export type AddRadioStationResult =
    | { status: 'ADDED' | 'DUPLICATE'; name: string }
    | { status: 'LIMIT' | 'FAILED' };

/**
 * Outcome of adding several stations: how many were stored and why the others were not
 */
export interface AddRadioStationsResult {
    added: number;
    /** The URL is already saved in the guild, or repeats in the input */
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
 * Make a station name unique within a guild by appending `-2`, `-3`, ... until it is free.
 * The name stays within {@link RADIO_NAME_MAX_LENGTH}.
 *
 * @param taken - The lower-cased names already in use
 */
const makeUniqueName = (name: string, taken: ReadonlySet<string>): string => {
    if (!taken.has(name.toLowerCase())) return name;

    for (let counter = 2; ; counter++) {
        const suffix = `-${counter}`;
        const candidate = name.slice(0, RADIO_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix;
        if (!taken.has(candidate.toLowerCase())) return candidate;
    }
};

/**
 * Radio stations saved per guild. Reads go straight to the database, there is no cache.
 *
 * A guild keeps a stream URL only once. Names are unique too (case-insensitive),
 * a name that is taken gets a number appended instead of being refused.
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
        const outcome = this.store(guildId, [{ name, url }], userId)?.[0];
        if (!outcome) return { status: 'FAILED' };

        return outcome.status === 'LIMIT' ? { status: 'LIMIT' } : { status: outcome.status, name: outcome.name };
    }

    /**
     * Add stations in one transaction, skipping known URLs and anything over the guild limit
     *
     * @param userId - The user who adds the stations
     * @returns The counts, or `null` when the database failed
     */
    public addMany(guildId: string, stations: RadioStationInput[], userId: string): AddRadioStationsResult | null {
        const outcomes = this.store(guildId, stations, userId);
        if (!outcomes) return null;

        const result: AddRadioStationsResult = { added: 0, duplicate: 0, overLimit: 0 };
        for (const { status } of outcomes) {
            if (status === 'ADDED') result.added++;
            else if (status === 'DUPLICATE') result.duplicate++;
            else result.overLimit++;
        }
        return result;
    }

    /**
     * Store stations in one transaction and report what happened to each, in input order.
     * The guild is read once, so the names and URLs of earlier entries count for later ones.
     *
     * @returns One outcome per station, or `null` when the database failed
     */
    private store(
        guildId: string,
        stations: RadioStationInput[],
        userId: string,
    ): Array<{ status: 'ADDED' | 'DUPLICATE' | 'LIMIT'; name: string }> | null {
        try {
            const outcomes = this.bot.databaseManager?.executeTransaction((db) => {
                const rows = db
                    .prepare('SELECT name, url FROM radio_stations WHERE guild_id = ?')
                    .all(guildId) as Pick<RadioStationTableRow, 'name' | 'url'>[];
                const names = new Set(rows.map((row) => row.name.toLowerCase()));
                const nameByUrl = new Map(rows.map((row) => [row.url, row.name]));
                const insert = db.prepare(`
                    INSERT INTO radio_stations (guild_id, name, url, created_by, created_at)
                    VALUES (?, ?, ?, ?, ?)
                `);

                return stations.map((station) => {
                    const knownName = nameByUrl.get(station.url);
                    if (knownName !== undefined) {
                        return { status: 'DUPLICATE' as const, name: knownName };
                    }

                    if (names.size >= RADIO_STATION_LIMIT) {
                        return { status: 'LIMIT' as const, name: station.name };
                    }

                    const name = makeUniqueName(station.name, names);
                    insert.run(guildId, name, station.url, userId, Date.now());
                    names.add(name.toLowerCase());
                    nameByUrl.set(station.url, name);
                    return { status: 'ADDED' as const, name };
                });
            });

            return outcomes ?? null;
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
