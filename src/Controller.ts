import {
    loadControllerI18Next,
    loadDatabase,
    loadLocalNode,
    loadSite,
    registerSlashCommands,
    setEnvironment
} from './loader/index.js';
import { collectSecrets } from './lib/logger/collectSecrets.js';
import { ConsoleSink } from './lib/logger/ConsoleSink.js';
import { FileSink } from './lib/logger/FileSink.js';
import { Logger } from './lib/logger/Logger.js';
import { LogStore } from './lib/logger/LogStore.js';
import { logProcessErrors } from './lib/logger/processErrors.js';
import { ShardLogReceiver } from './lib/logger/ShardLogReceiver.js';
import { MaintenanceManager } from './lib/MaintenanceManager.js';
import { LocalNodeController } from './lib/localnode/LocalNodeController.js';
import { ShardSupervisor } from './lib/shard/ShardSupervisor.js';
import { ControllerShutdown } from './lib/shutdown/ControllerShutdown.js';
import { ShardingController } from './ShardingController.js';
import { getSysInfo } from './utils/functions/getSysInfo.js';
import { cst } from './utils/constants.js';

import type { Bot, SystemInfo } from './@types/index.js';


export class Controller {
    #bot: Bot;
    #shardManager: ShardingController;
    #shardSupervisor: ShardSupervisor;
    #localNodeController: LocalNodeController;
    #shutdown: ControllerShutdown;
    #logStore: LogStore;
    readonly #log: Logger;

    constructor() {
        const fileSink = new FileSink(cst.logger.logDir);
        this.#logStore = new LogStore(5_000, fileSink.readCurrent());

        // The controller is the only process that prints and writes, the records of the shards included
        const sinks = [new ConsoleSink(), fileSink, this.#logStore];
        const logger = new Logger('main', sinks);
        logProcessErrors(logger, true);
        this.#log = logger.child('Controller');

        this.#bot = {
            blacklist: cst.config.blacklist,
            config: cst.config,
            logger,
            sysInfo: {} as SystemInfo,
            i18n: null,
            lang: null
        } as unknown as Bot;

        setEnvironment(this.#bot.config, logger);
        logger.setLevel(this.#bot.config.logger.level);
        fileSink.retentionDays = this.#bot.config.logger.retentionDays;
        void fileSink.maintain();
        this.#log.debug('Configuration loaded');

        // The web dashboard switches maintenance mode; the flag is shared with the shards through the database
        this.#bot.maintenanceManager = new MaintenanceManager(this.#bot);

        this.#shardManager = new ShardingController();
        this.#shardSupervisor = new ShardSupervisor(this.#bot, this.#shardManager.manager);
        this.#shardSupervisor.attach();
        new ShardLogReceiver(sinks).attach(this.#shardManager.manager);
        // After the ShardingController, which reads the token from `.env`
        logger.addSecrets(collectSecrets(this.#bot.config));

        this.#localNodeController = new LocalNodeController(
            this.#bot.config.localNode.downloadLink!,
            this.#bot.logger,
            this.#bot.config.localNode.autoRestart
        );

        this.#shutdown = new ControllerShutdown(this.#bot, this.#shardManager.manager, this.#shardSupervisor, this.#localNodeController);
        this.#shutdown.listen();
    }


    public async init() {
        this.#bot.sysInfo = await getSysInfo(this.#log);

        try {
            await this.#start();
        } catch (error) {
            // A shutdown during the startup makes the step that is running fail
            if (!this.#shutdown.isActive) {
                this.#log.error('Failed to start the bot', error);
                await this.#shutdown.start('startup failed', 1);
            }
        }
    }


    async #start(): Promise<void> {
        // Before anything else: nothing is started without the database
        await loadDatabase(this.#bot);
        if (this.#shutdown.isActive) return;

        await loadControllerI18Next(this.#bot);
        if (this.#shutdown.isActive) return;

        if (this.#bot.config.localNode.enabled) {
            await loadLocalNode(this.#bot, this.#localNodeController);
        }
        if (this.#shutdown.isActive) return;

        await this.#shardManager.spwan();
        if (this.#shutdown.isActive) return;

        // Not awaited: Discord rate limits this request
        void registerSlashCommands(this.#bot, process.env.BOT_TOKEN ?? '');

        if (this.#bot.config.webDashboard.enabled) {
            this.#shutdown.setApiServer(await loadSite(this.#bot, this.#shardSupervisor, this.#localNodeController, this.#logStore));
        }

        this.#log.info('Bot started');
    }
}
