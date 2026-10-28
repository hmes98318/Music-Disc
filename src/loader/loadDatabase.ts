import { DatabaseManager } from '../lib/DatabaseManager.js';

import type { Bot } from '../@types/index.js';


/**
 * Open the database of a process. The process ends when that fails: without the database
 * the blacklist and the maintenance mode would be off without anyone noticing.
 */
export const loadDatabase = async (bot: Bot): Promise<void> => {
    bot.databaseManager = new DatabaseManager(bot);

    try {
        bot.databaseManager.initialize();
    } catch (error) {
        bot.logger.child('Database').error('Failed to open the database', error);
        await bot.logger.flush();
        process.exit(1);
    }
};
