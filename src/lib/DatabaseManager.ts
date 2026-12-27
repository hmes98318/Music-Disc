import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';

import type { BaseBot } from '../@types/index.js';


/** Version of the tables. Raise it with every change to them. */
const SCHEMA_VERSION = 1;

type DatabaseTransaction<T extends unknown[], R> = (db: Database.Database, ...args: T) => R;

/**
 * Tables that hold per-guild data. `playlist_tracks` and `queue_playback` are not listed,
 * they are removed with their playlist or queue (ON DELETE CASCADE).
 * Add every new table with a `guild_id` column here.
 */
const GUILD_TABLES = ['queues', 'guild_volumes', 'guild_languages', 'playlists', 'radio_stations'] as const;

export class DatabaseManager {
    private readonly bot: BaseBot;
    private readonly dbPath: string;
    private db: Database.Database | null = null;

    constructor(bot: BaseBot) {
        this.bot = bot;
        this.dbPath = bot.config.database.path;
    }

    /**
     * Open the database, creating its tables when it is new
     *
     * @throws When the database cannot be opened or set up, or has another schema version.
     * It is closed again.
     */
    public initialize(): void {
        try {
            const dir = dirname(this.dbPath);
            if (!existsSync(dir)) {
                mkdirSync(dir, { recursive: true });
            }

            this.db = new Database(this.dbPath);
            this.configureConnection(this.db);
            this.initializeSchema(this.db);

            this.bot.logger.child('Database').info('Database opened', { path: this.dbPath });
        } catch (error) {
            this.close();
            throw new Error(`Failed to initialize database at ${this.dbPath}: ${error}`, { cause: error });
        }
    }

    /**
     * @throws When the database is not open: before {@link initialize} or after {@link close}
     */
    public getDatabase(): Database.Database {
        if (!this.db) {
            throw new Error('The database is not open');
        }

        return this.db;
    }

    /**
     * Run an operation in one write transaction. It is rolled back if the operation throws.
     *
     * The write lock is taken at the start (`BEGIN IMMEDIATE`), waiting for other processes. A deferred
     * transaction that reads first fails at once when another process commits before it writes.
     *
     * @returns The operation's result
     * @throws When the database is not open
     */
    public executeTransaction<T extends unknown[], R = void>(
        operation: DatabaseTransaction<T, R>,
        ...args: T
    ): R {
        const db = this.getDatabase();
        const transaction = db.transaction((...transactionArgs: T) => {
            return operation(db, ...transactionArgs);
        });

        return transaction.immediate(...args);
    }

    /**
     * Delete everything stored for a guild in one transaction: queue, playlists and their tracks,
     * radio stations, language and volume.
     * @param guildId - The guild to delete the data of
     */
    public deleteGuildData(guildId: string): void {
        this.executeTransaction((db, id: string) => {
            for (const table of GUILD_TABLES) {
                db.prepare(`DELETE FROM ${table} WHERE guild_id = ?`).run(id);
            }
        }, guildId);
    }

    public close(): void {
        if (!this.db) {
            return;
        }

        // The last connection to close moves the WAL into the database and removes it
        this.db.close();
        this.db = null;
        this.bot.logger.child('Database').info('Database closed');
    }

    private configureConnection(db: Database.Database): void {
        // better-sqlite3 starts with most of these, they are set so the bot does not depend on how it was built
        db.pragma('journal_mode = WAL');   // Readers and the writer do not block each other
        db.pragma('synchronous = NORMAL'); // A power loss may undo the latest commits, the database stays intact
        db.pragma('temp_store = MEMORY');
        db.pragma('foreign_keys = ON');    // Needed by ON DELETE CASCADE
        db.pragma('busy_timeout = 5000');  // Wait for another process that is writing
    }

    /**
     * Create the tables of a new database and record their version. Tables that exist are
     * never changed, so a database of another version is refused.
     *
     * One write transaction, as the processes of the bot open the database at the same time
     *
     * @throws When the database has tables of another schema version
     */
    private initializeSchema(db: Database.Database): void {
        db.transaction(() => {
            const version = db.pragma('user_version', { simple: true }) as number;
            if (version === SCHEMA_VERSION) {
                return;
            }

            if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table'").get()) {
                throw new Error(
                    `The database has schema version ${version}, but this bot needs version ${SCHEMA_VERSION}. ` +
                    'Move the file away to start with an empty database.'
                );
            }

            db.exec(`
                CREATE TABLE queues (
                    guild_id TEXT PRIMARY KEY,
                    voice_channel_id TEXT NOT NULL,
                    text_channel_id TEXT NOT NULL,
                    tracks TEXT NOT NULL
                );

                -- Saved every few seconds while playing, apart from the tracks so that those are not rewritten
                CREATE TABLE queue_playback (
                    guild_id TEXT PRIMARY KEY,
                    volume INTEGER NOT NULL,
                    repeat_mode INTEGER NOT NULL,
                    paused INTEGER NOT NULL,
                    position INTEGER NOT NULL,
                    FOREIGN KEY (guild_id) REFERENCES queues(guild_id) ON DELETE CASCADE
                );

                CREATE TABLE guild_volumes (
                    guild_id TEXT PRIMARY KEY,
                    volume INTEGER NOT NULL
                );

                CREATE TABLE guild_languages (
                    guild_id TEXT PRIMARY KEY,
                    language TEXT NOT NULL
                );

                CREATE TABLE blacklisted_users (
                    user_id TEXT PRIMARY KEY,
                    created_by TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE bot_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE playlists (
                    id INTEGER PRIMARY KEY,
                    guild_id TEXT NOT NULL,
                    name TEXT NOT NULL COLLATE NOCASE,
                    created_by TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    UNIQUE(guild_id, name)
                );

                CREATE TABLE playlist_tracks (
                    id INTEGER PRIMARY KEY,
                    playlist_id INTEGER NOT NULL,
                    title TEXT NOT NULL,
                    url TEXT NOT NULL,
                    encoded TEXT,
                    author TEXT,
                    duration INTEGER,
                    position INTEGER NOT NULL,
                    added_by TEXT NOT NULL,
                    added_at INTEGER NOT NULL,
                    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
                );

                CREATE INDEX idx_playlist_tracks_playlist_position
                    ON playlist_tracks(playlist_id, position);

                CREATE TABLE radio_stations (
                    id INTEGER PRIMARY KEY,
                    guild_id TEXT NOT NULL,
                    name TEXT NOT NULL COLLATE NOCASE,
                    url TEXT NOT NULL,
                    created_by TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    UNIQUE(guild_id, name),
                    UNIQUE(guild_id, url)
                );
            `);
            db.pragma(`user_version = ${SCHEMA_VERSION}`);
        }).immediate();
    }
}
