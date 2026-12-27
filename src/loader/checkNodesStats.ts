import type { LavaShark } from 'lavashark';
import type { Bot } from './../@types/index.js';


const checkNodesStats = async (bot: Bot, lavashark: LavaShark) => {
    const log = bot.logger.child('Lavalink');

    try {
        const nodes = lavashark.nodes;
        const pingList = await lavashark.nodesPing();

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const ping = pingList[i];

            if (ping === -1) {
                log.warn('Node is not connected', { node: node.identifier });
            }
            else {
                log.info('Node is connected', { node: node.identifier, ping });
            }
        }
    } catch (error) {
        log.error('Failed to check the nodes', error);
    }
};

export { checkNodesStats };