import type { Logger } from './logger/Logger.js';
import type { BaseBot } from '../@types/index.js';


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
    readonly #log: Logger;
    readonly #bot: BaseBot;

    constructor(bot: BaseBot) {
        this.#bot = bot;
        this.#log = bot.logger.child('Maintenance');
    }

    /**
     * Whether maintenance mode is on. A database that cannot be read counts as off.
     */
    public isEnabled(): boolean {
        try {
            const db = this.#bot.databaseManager.getDatabase();
            const row = db.prepare('SELECT value FROM bot_settings WHERE key = ?').get(SETTING_KEY) as { value: string } | undefined;
            return row?.value === '1';
        } catch (error) {
            this.#log.error('Failed to read the maintenance flag', error);
            return false;
        }
    }

    /**
     * Turn maintenance mode on or off. This only stores the flag, shards bring themselves in line with `MaintenanceEnforcer`.
     *
     * @returns `false` when the flag could not be stored
     */
    public setEnabled(enabled: boolean): boolean {
        try {
            this.#bot.databaseManager.executeTransaction((db, value: string) => {
                db.prepare('INSERT OR REPLACE INTO bot_settings (key, value) VALUES (?, ?)').run(SETTING_KEY, value);
            }, enabled ? '1' : '0');
            return this.isEnabled() === enabled;
        } catch (error) {
            this.#log.error('Failed to store the maintenance flag', error);
            return false;
        }
    }
}
