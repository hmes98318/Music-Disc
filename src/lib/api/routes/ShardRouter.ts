import { ShardOperationError } from '../../shard/ShardSupervisor.js';
import { accepted, ok, problem } from '../http.js';
import { shardIdParamsSchema } from '../validators/schemas.js';
import { validateParams } from '../validators/validate.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';
import type { ShardOperation, ShardOperationErrorCode } from '../../../@types/index.js';


/** Status and title of what a shard operation can be refused for */
const OPERATION_ERRORS: Record<ShardOperationErrorCode, { status: number; title: string }> = {
    SHARD_NOT_FOUND: { status: 404, title: 'Shard not found' },
    SHARD_OPERATION_IN_PROGRESS: { status: 409, title: 'Another shard operation is running' },
    SHARD_NOT_RUNNING: { status: 409, title: 'Shard is not running' },
    SESSION_LIMIT_LOW: { status: 409, title: 'Too few session starts left' },
    SHARD_OFFLINE: { status: 503, title: 'Shard offline' },
    BOT_SHUTTING_DOWN: { status: 503, title: 'Bot is shutting down' },
};


/**
 * Handles shard management routes. Starting and stopping take a while, so they answer with
 * `202` and the operation, which `GET /api/shards` keeps reporting until it is done.
 *   GET    /api/shards                    - Every shard, the gateway info and the running operation
 *   GET    /api/shards/:shardId           - One shard with its latest events
 *   POST   /api/shards/restarts           - Restart every shard, one after the other
 *   POST   /api/shards/:shardId/restarts  - Restart one shard; start it when it is not running
 *   DELETE /api/shards/:shardId/process   - Stop one shard
 */
export class ShardRouter extends BaseRouter {
    constructor(...args: ConstructorParameters<typeof BaseRouter>) {
        super(...args);
        this.registerRoutes();
    }

    protected registerRoutes(): void {
        this.router.get('/', this.#list.bind(this));
        this.router.post('/restarts', this.#restartAll.bind(this));
        this.router.get('/:shardId', this.#detail.bind(this));
        this.router.post('/:shardId/restarts', this.#restart.bind(this));
        this.router.delete('/:shardId/process', this.#stop.bind(this));
    }

    /**
     * GET /api/shards
     * Everything but the gateway info is read from memory.
     */
    async #list(_req: Request, res: Response): Promise<Response> {
        return ok(res, {
            items: this.shardSupervisor.list(),
            gateway: await this.shardSupervisor.getGatewayInfo(),
            queuePersistence: { enabled: this.bot.config.queuePersistence.enabled },
            operation: this.shardSupervisor.operation,
        });
    }

    /**
     * GET /api/shards/:shardId
     */
    #detail(req: Request, res: Response): Response {
        const params = validateParams(shardIdParamsSchema, req, res);
        if (!params) return res as unknown as Response;

        const shard = this.shardSupervisor.get(params.shardId);
        if (!shard) {
            return this.#problem(res, new ShardOperationError('SHARD_NOT_FOUND', `Shard ${params.shardId} does not exist.`));
        }

        return ok(res, { ...shard, events: this.shardSupervisor.getEvents(params.shardId) });
    }

    /**
     * POST /api/shards/restarts
     * Response 202: { operation }
     */
    async #restartAll(_req: Request, res: Response): Promise<Response> {
        return this.#start(res, () => this.shardSupervisor.restartAll());
    }

    /**
     * POST /api/shards/:shardId/restarts
     * Response 202: { operation }
     */
    async #restart(req: Request, res: Response): Promise<Response> {
        const params = validateParams(shardIdParamsSchema, req, res);
        if (!params) return res as unknown as Response;

        return this.#start(res, () => this.shardSupervisor.restart(params.shardId));
    }

    /**
     * DELETE /api/shards/:shardId/process
     * Response 202: { operation }
     */
    async #stop(req: Request, res: Response): Promise<Response> {
        const params = validateParams(shardIdParamsSchema, req, res);
        if (!params) return res as unknown as Response;

        return this.#start(res, () => this.shardSupervisor.stop(params.shardId));
    }

    async #start(res: Response, begin: () => Promise<ShardOperation>): Promise<Response> {
        try {
            return accepted(res, { operation: await begin() });
        }
        catch (error) {
            if (error instanceof ShardOperationError) {
                return this.#problem(res, error);
            }

            this.bot.logger.api( `Failed to start the shard operation: ${error}`);
            return problem(res, {
                status: 500,
                title: 'Shard operation failed',
                detail: 'The shard operation could not be started.',
                code: 'SHARD_OPERATION_FAILED',
            });
        }
    }

    #problem(res: Response, error: ShardOperationError): Response {
        const { status, title } = OPERATION_ERRORS[error.code];

        return problem(res, { status, title, detail: error.message, code: error.code });
    }
}
