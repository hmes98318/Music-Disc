import { parseCookie } from 'cookie';
import { Router } from 'express';

import type { Request } from 'express';
import type { BaseBot } from '../../../@types/index.js';
import type { Logger } from '../../logger/Logger.js';
import type { LogStore } from '../../logger/LogStore.js';
import type { LocalNodeController } from '../../localnode/LocalNodeController.js';
import type { ShardSupervisor } from '../../shard/ShardSupervisor.js';
import type { SessionManager } from '../../session-manager/SessionManager.js';


/**
 * Shared dependencies injected into every router.
 */
export interface RouterDependencies {
    bot: BaseBot;
    shardSupervisor: ShardSupervisor;
    localNodeController: LocalNodeController;
    sessionManager: SessionManager;
    logStore: LogStore;
}


/**
 * Abstract base class for all API routers.
 * Subclasses must implement `registerRoutes` to attach their route handlers.
 */
export abstract class BaseRouter {
    protected readonly router: Router;
    protected readonly bot: BaseBot;
    protected readonly shardSupervisor: ShardSupervisor;
    protected readonly localNodeController: LocalNodeController;
    protected readonly sessionManager: SessionManager;
    protected readonly logStore: LogStore;

    constructor(deps: RouterDependencies) {
        this.router = Router();
        this.bot = deps.bot;
        this.shardSupervisor = deps.shardSupervisor;
        this.localNodeController = deps.localNodeController;
        this.sessionManager = deps.sessionManager;
        this.logStore = deps.logStore;

        /**
         * NOTE: registerRoutes() is intentionally NOT called here.
         * Subclasses must call this.registerRoutes() at the end of their own
         * constructor — after class field initializers have run — to avoid
         * "Receiver must be an instance of class X" errors caused by accessing
         * private (#) fields before they are initialized.
         */
    }

    /** The logger of the API */
    protected get log(): Logger {
        return this.bot.logger.child('Api');
    }

    /**
     * Attach all route handlers to `this.router`.
     * Called automatically in the constructor.
     */
    protected abstract registerRoutes(): void;

    /**
     * Parses the `sessionId` cookie from the incoming request.
     * Centralises cookie parsing so subclasses do not repeat the same logic.
     */
    protected getSessionId(req: Request): string {
        return parseCookie(req.headers.cookie ?? '')['sessionId'] ?? '';
    }

    /**
     * Returns the configured Express Router instance.
     */
    public getRouter(): Router {
        return this.router;
    }
}
