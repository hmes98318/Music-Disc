import { problem } from '../http.js';
import { isRecord } from '../../../utils/functions/isRecord.js';

import type { Request, Response, NextFunction, ErrorRequestHandler } from 'express';
import type { Logger } from '../../logger/Logger.js';


/**
 * Express error handler of the API.
 *
 * Without one, Express answers with an HTML page that carries the stack trace,
 * including the paths of the server.
 */
export class ErrorMiddleware {
    readonly #log: Logger;

    constructor(log: Logger) {
        this.#log = log;
    }

    /**
     * Returns the Express error handler. It reports a rejected request with its
     * 4xx status, and logs anything else and answers 500.
     */
    public handle(): ErrorRequestHandler {
        return (error: unknown, req: Request, res: Response, next: NextFunction): void => {
            // Express can only close the connection of a response that is under way
            if (res.headersSent) {
                next(error);
                return;
            }

            const status = ErrorMiddleware.#clientErrorStatus(error);
            if (status !== null) {
                problem(res, {
                    status,
                    title: 'Invalid request',
                    detail: 'The request could not be read.',
                    code: 'INVALID_REQUEST',
                });
                return;
            }

            this.#log.error('Request failed', error, { method: req.method, path: req.path });
            problem(res, {
                status: 500,
                title: 'Internal server error',
                detail: 'The request failed. The bot log has the reason.',
                code: 'INTERNAL_ERROR',
            });
        };
    }

    /** The 4xx status that body parsing and routing attach to an error, if any */
    static #clientErrorStatus(error: unknown): number | null {
        const status = isRecord(error) ? error.status : undefined;
        return typeof status === 'number' && status >= 400 && status < 500 ? status : null;
    }
}
