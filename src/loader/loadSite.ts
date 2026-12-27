import { ApiServer } from '../lib/api/ApiServer.js';
import { SessionManager } from '../lib/session-manager/SessionManager.js';

import type { BaseBot } from './../@types/index.js';
import type { LocalNodeController } from '../lib/localnode/LocalNodeController.js';
import type { ShardSupervisor } from '../lib/shard/ShardSupervisor.js';
import type { LogStore } from '../lib/logger/LogStore.js';


const loadSite = async (
    bot: BaseBot,
    shardSupervisor: ShardSupervisor,
    localNodeController: LocalNodeController,
    logStore: LogStore
): Promise<ApiServer> => {
    bot.logger.child('Api').debug('Loading the web dashboard');

    const sessionManager = new SessionManager(
        bot.config.webDashboard.sessionManager,
        bot.config.webDashboard.ipBlocker,
    );

    const server = new ApiServer(bot, shardSupervisor, localNodeController, sessionManager, logStore);
    await server.listen();

    return server;
};

export { loadSite };