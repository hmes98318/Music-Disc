import { loadControllerI18Next, loadDatabase, loadLocalNode, loadSite, setEnvironment } from './loader/index.js';
import { Logger } from './lib/Logger.js';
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

    constructor() {
        this.#bot = {
            shardId: -1,
            blacklist: cst.config.blacklist,
            config: cst.config,
            logger: new Logger(cst.logger.format, cst.logger.logDir),
            sysInfo: {} as SystemInfo,
            stats: {
                guildsCount: [-1],
                lastRefresh: null,
            },
            i18n: null,
            lang: null
        } as unknown as Bot;

        setEnvironment(this.#bot.config, this.#bot.logger);
        this.#bot.logger.shard( 'Set environment variables.');

        // The web dashboard switches maintenance mode; the flag is shared with the shards through the database
        this.#bot.maintenanceManager = new MaintenanceManager(this.#bot);

        this.#shardManager = new ShardingController();
        this.#shardSupervisor = new ShardSupervisor(this.#bot, this.#shardManager.manager);
        this.#shardSupervisor.attach();
        // Register IPC listener so all shard log messages are routed through this Logger instance.
        this.#bot.logger.attachShardManager(this.#shardManager.manager);

        this.#localNodeController = new LocalNodeController(
            this.#bot.config.localNode.downloadLink!,
            this.#bot.logger,
            this.#bot.config.localNode.autoRestart
        );

        this.#shutdown = new ControllerShutdown(this.#bot, this.#shardManager.manager, this.#shardSupervisor, this.#localNodeController);
        this.#shutdown.listen();
    }


    public async init() {
        this.#bot.sysInfo = await getSysInfo();

        try {
            await this.#start();
        } catch (error) {
            // A shutdown during the startup makes the step that is running fail
            if (!this.#shutdown.isActive) {
                throw error;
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

        if (this.#bot.config.webDashboard.enabled) {
            this.#shutdown.setApiServer(await loadSite(this.#bot, this.#shardManager.manager, this.#localNodeController));
        }

        this.#bot.logger.shard( cst.color.green + '*** ShardingController initialization completed ***' + cst.color.white);
        this.#bot.logger.shard( 'Launching sharding process...');
    }
}
