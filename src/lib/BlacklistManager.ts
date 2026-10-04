import type { BlacklistedUserTableRow, Bot } from '../@types/index.js';


/**
 * Persistent global user blacklist.
 *
 * Every check reads the database. Shards are separate processes, so an
 * in-memory copy would not see a change made by another shard.
 */
export class BlacklistManager {
    private readonly bot: Bot;

    constructor(bot: Bot) {
        this.bot = bot;
    }

    /**
     * Add a user to the blacklist
     *
     * @param userId - The user to blacklist
     * @param createdBy - The user who adds the entry
     * @returns `false` when the user is already listed or the database failed
     */
    public add(userId: string, createdBy: string): boolean {
        try {
            const changes = this.bot.databaseManager?.executeTransaction((db, id: string) => {
                return db
                    .prepare('INSERT OR IGNORE INTO blacklisted_users (user_id, created_by, created_at) VALUES (?, ?, ?)')
                    .run(id, createdBy, Date.now())
                    .changes;
            }, userId);

            return (changes ?? 0) > 0;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[BlacklistManager] Failed to add user ${userId}: ${error}`);
            return false;
        }
    }

    /**
     * Remove a user from the blacklist
     *
     * @returns `false` when the user is not listed or the database failed
     */
    public remove(userId: string): boolean {
        try {
            const changes = this.bot.databaseManager?.executeTransaction((db, id: string) => {
                return db.prepare('DELETE FROM blacklisted_users WHERE user_id = ?').run(id).changes;
            }, userId);

            return (changes ?? 0) > 0;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[BlacklistManager] Failed to remove user ${userId}: ${error}`);
            return false;
        }
    }

    /**
     * Get every blacklisted user ID in the order they were added
     */
    public getAll(): string[] {
        try {
            const rows = this.bot.databaseManager?.getDatabase()
                ?.prepare('SELECT user_id FROM blacklisted_users ORDER BY rowid')
                .all() as Array<Pick<BlacklistedUserTableRow, 'user_id'>> | undefined;

            return rows?.map((row) => row.user_id) ?? [];
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[BlacklistManager] Failed to list users: ${error}`);
            return [];
        }
    }

    /**
     * Check whether a user is blacklisted
     */
    public has(userId: string): boolean {
        try {
            const row = this.bot.databaseManager?.getDatabase()
                ?.prepare('SELECT 1 FROM blacklisted_users WHERE user_id = ?')
                .get(userId);

            return row !== undefined;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[BlacklistManager] Failed to check user ${userId}: ${error}`);
            return false;
        }
    }
}
