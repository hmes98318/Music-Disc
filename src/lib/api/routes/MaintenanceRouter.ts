import { embeds } from '../../../embeds/index.js';
import { ok, problem } from '../http.js';
import { maintenanceModeSchema } from '../validators/schemas.js';
import { validateBody } from '../validators/validate.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';


/**
 * Handles maintenance routes:
 *   GET  /api/maintenance         - Whether maintenance mode is on
 *   PUT  /api/maintenance         - Turn maintenance mode on or off
 *   POST /api/maintenance/notices - Send a maintenance notice to all active players
 */
export class MaintenanceRouter extends BaseRouter {
    constructor(...args: ConstructorParameters<typeof BaseRouter>) {
        super(...args);
        this.registerRoutes();
    }

    protected registerRoutes(): void {
        this.router.get('/', this.#getMode.bind(this));
        this.router.put('/', this.#setMode.bind(this));
        this.router.post('/notices', this.#sendNotice.bind(this));
    }

    /**
     * GET /api/maintenance
     * Response: { enabled: boolean }
     */
    #getMode(_req: Request, res: Response): Response {
        return ok(res, { enabled: this.bot.maintenanceManager?.isEnabled() ?? false });
    }

    /**
     * PUT /api/maintenance
     * Stores the flag, then makes every running shard apply it: set the status and, when turning it on,
     * notify the channels with a player and end the playback.
     * A shard that is not running applies the stored flag when it starts.
     * Body: { enabled: boolean }
     * Response: { enabled: boolean, pendingShardIds: number[] } — the shards that did not apply it now
     */
    async #setMode(req: Request, res: Response): Promise<Response> {
        const body = validateBody(maintenanceModeSchema, req, res);
        if (!body) return res as unknown as Response;

        const maintenanceManager = this.bot.maintenanceManager;
        if (!maintenanceManager?.setEnabled(body.enabled)) {
            return problem(res, {
                status: 503,
                title: 'Maintenance mode not saved',
                detail: 'The maintenance mode could not be stored in the database.',
                code: 'MAINTENANCE_MODE_NOT_SAVED',
            });
        }

        this.bot.logger.api( `Maintenance mode ${body.enabled ? 'enabled' : 'disabled'}`);

        const outcome = await this.shardSupervisor.evalAll((client) => client.maintenanceManager?.apply(client));
        const pendingShardIds = [...outcome.offlineShardIds, ...outcome.failedShardIds].sort((left, right) => left - right);

        if (pendingShardIds.length > 0) {
            this.bot.logger.api( `Maintenance mode not applied on shards ${pendingShardIds.join(', ')} yet`);
        }

        return ok(res, { enabled: maintenanceManager.isEnabled(), pendingShardIds });
    }

    /**
     * POST /api/maintenance/notices
     * Sends a maintenance embed to every channel with an active player on the running shards.
     * Response: { sentGuildCount: number, offlineShardIds: number[] } — the shards that were not asked
     */
    async #sendNotice(_req: Request, res: Response): Promise<Response> {
        const maintainEmbed = embeds.maintainNotice(this.bot);

        const outcome = await this.shardSupervisor.evalAll(
            async (client, context) => {
                const deliveries = await Promise.all(
                    Array.from(client.lavashark.players.values()).map(async (player) => {
                        const channel = player.metadata?.channel;
                        if (!channel || !('send' in channel)) {
                            return 0;
                        }

                        try {
                            await (channel as { send: (payload: unknown) => Promise<unknown> })
                                .send({ embeds: [context.maintainEmbed] });
                            return 1;
                        }
                        catch {
                            return 0;
                        }
                    })
                );

                return deliveries.reduce<number>((total, count) => total + count, 0);
            },
            { maintainEmbed }
        );

        if (outcome.results.length === 0) {
            return problem(res, {
                status: 503,
                title: 'Maintenance notice failed',
                detail: 'No shard was able to send the maintenance notice.',
                code: 'MAINTENANCE_NOTICE_FAILED',
            });
        }

        const sentGuildCount = outcome.results.reduce((total, result) => total + result.value, 0);
        const offlineShardIds = [...outcome.offlineShardIds, ...outcome.failedShardIds].sort((left, right) => left - right);

        return ok(res, { sentGuildCount, offlineShardIds });
    }
}
