import { ApiServer } from '../lib/api/ApiServer.js';
import { SessionManager } from '../lib/session-manager/SessionManager.js';

import type { Bot } from './../@types/index.js';
import type { LocalNodeController } from '../lib/localnode/LocalNodeController.js';
import type { ShardSupervisor } from '../lib/shard/ShardSupervisor.js';


const loadSite = async (bot: Bot, shardSupervisor: ShardSupervisor, localNodeController: LocalNodeController): Promise<ApiServer> => {
    bot.logger.api( `-> loading Web Framework ......`);

    const sessionManager = new SessionManager(
        bot.config.webDashboard.sessionManager,
        bot.config.webDashboard.ipBlocker,
    );

    const server = new ApiServer(bot, shardSupervisor, localNodeController, sessionManager);
    await server.listen();

    return server;
};

export { loadSite };