import { NodeState } from 'lavashark';

import { ShardOperationError } from '../../shard/ShardSupervisor.js';
import { ok, problem } from '../http.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';


/**
 * Handles Lavalink node status routes:
 *   GET /api/nodes - Returns status info for all configured nodes
 */
export class NodeRouter extends BaseRouter {
    constructor(...args: ConstructorParameters<typeof BaseRouter>) {
        super(...args);
        this.registerRoutes();
    }

    protected registerRoutes(): void {
        this.router.get('/', this.#list.bind(this));
    }

    /**
     * GET /api/nodes
     * Asks one running shard for the info, stats, and ping of each node. Every shard has the same nodes.
     */
    async #list(_req: Request, res: Response): Promise<Response> {
        try {
            const nodesStatusList = await this.shardSupervisor.evalOnAny(
                async (client, context) => {
                    const nodesPromises = client.lavashark.nodes.map(async (node) => {
                        if (node.state !== context.NodeState.CONNECTED) {
                            return { id: node.identifier, state: node.state, info: {}, stats: {}, ping: -1 };
                        }

                        try {
                            const timeout = new Promise<never>((_, reject) =>
                                setTimeout(() => reject(new Error(`nodes_status "${node.identifier}" Timeout`)), 1500)
                            );

                            const [nodeInfo, nodeStats, nodePing] = await (Promise.race([
                                Promise.all([node.getInfo(), node.getStats(), client.lavashark.nodePing(node)]),
                                timeout,
                            ]) as Promise<[unknown, unknown, number]>);

                            return { id: node.identifier, state: node.state, info: nodeInfo, stats: nodeStats, ping: nodePing };
                        }
                        catch (_) {
                            return { id: node.identifier, state: node.state, info: {}, stats: {}, ping: -1 };
                        }
                    });

                    return Promise.all(nodesPromises);
                },
                { NodeState }
            );

            return ok(res, { items: nodesStatusList });
        }
        catch (error) {
            this.bot.logger.api( `Error while fetching node data: ${error}`);
            return problem(res, {
                status: 503,
                title: 'Node status unavailable',
                detail: error instanceof ShardOperationError
                    ? 'No shard is running to ask for the Lavalink node status.'
                    : 'Failed to retrieve Lavalink node status from the shards.',
                code: 'NODE_STATUS_UNAVAILABLE',
            });
        }
    }
}
