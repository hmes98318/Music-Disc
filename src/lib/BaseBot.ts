import i18next from 'i18next';

import { DatabaseManager } from './DatabaseManager.js';
import { Language } from './i18n/Language.js';
import { MaintenanceManager } from './MaintenanceManager.js';

import type { i18n } from 'i18next';
import type { Config, SystemInfo } from '../@types/index.js';
import type { Logger } from './logger/Logger.js';


/**
 * What every process of the bot has. The controller needs nothing more.
 */
export class BaseBot {
    public readonly config: Config;
    public readonly logger: Logger;
    public readonly lang: Language;
    /** The instance that `lang` initializes while the process starts */
    public readonly i18n: i18n = i18next;
    /** Filled in while the process starts, see `getSysInfo` */
    public sysInfo: SystemInfo = {
        startupTime: new Date(),
        os_version: '',
        bot_version: '',
        node_version: '',
        dc_version: '',
        shark_version: '',
        cpu: ''
    };

    /** Opened by `loadDatabase` */
    public readonly databaseManager: DatabaseManager;
    public readonly maintenanceManager: MaintenanceManager;

    /**
     * @param config - The complete configuration, as `setEnvironment` leaves it
     * @param logger - Logger of the process
     */
    constructor(config: Config, logger: Logger) {
        this.config = config;
        this.logger = logger;
        this.lang = new Language(logger.child('I18n'), config.bot.i18n.localePath, config.bot.i18n.defaultLocale);
        this.databaseManager = new DatabaseManager(this);
        this.maintenanceManager = new MaintenanceManager(this);
    }
}
