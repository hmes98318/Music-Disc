import { ok } from '../http.js';
import { botLogsQuerySchema } from '../validators/schemas.js';
import { validateQuery } from '../validators/validate.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';


/**
 * Handles bot logger routes:
 *   GET /api/logs/bot - Return a cursor-paginated slice of the log records that match the filters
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
     * Query: limit, before, after, level (the least severe), source, scope, q
     * Response: cursor-paginated log records, newest first, and the values that can be filtered on.
     */
    #getLogs(req: Request, res: Response): Response {
        const query = validateQuery(botLogsQuerySchema, req, res);
        if (!query) return res;

        const { q, ...filters } = query;
        return ok(res, { ...this.logStore.query({ ...filters, search: q }), facets: this.logStore.facets });
    }
}
