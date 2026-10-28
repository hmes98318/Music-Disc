import { ok } from '../http.js';
import { paginatedLogsQuerySchema } from '../validators/schemas.js';
import { validateQuery } from '../validators/validate.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';


/**
 * Handles bot logger routes:
 *   GET /api/logs/bot - Return a cursor-paginated slice of the log records
 */
export class LoggerRouter extends BaseRouter {
    constructor(...args: ConstructorParameters<typeof BaseRouter>) {
        super(...args);
        this.registerRoutes();
    }

    protected registerRoutes(): void {
        this.router.get('/bot', this.#getLogs.bind(this));
    }

    /**
     * GET /api/logs/bot
     * Query: limit, before, after
     * Response: cursor-paginated log records, newest first.
     */
    #getLogs(req: Request, res: Response): Response {
        const query = validateQuery(paginatedLogsQuerySchema, req, res);
        if (!query) return res;

        return ok(res, this.logStore.query(query));
    }
}
