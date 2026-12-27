import type { LocalNodeController } from '../lib/localnode/LocalNodeController.js';
import type { BaseBot } from './../@types/index.js';


const loadLocalNode = (bot: BaseBot, localNodeController: LocalNodeController) => {
    return new Promise<void>(async (resolve, reject) => {
        const log = bot.logger.child('LocalNode');

        const hasJava = await localNodeController.checkJavaVersion(true);

        if (!hasJava) {
            log.warn('Java is not installed, the local Lavalink node is not started. Install Java to run it');
            return resolve();
        }

        try {
            await localNodeController.initialize();
        }
        catch (error) {
            return reject(error);
        }

        // Not started: the bot is shutting down
        if (localNodeController.port === null) {
            return resolve();
        }

        log.info('Local Lavalink node is ready', {
            port: localNodeController.port,
            active: localNodeController.lavalinkPid !== null
        });
        resolve();
    });
};

export { loadLocalNode };