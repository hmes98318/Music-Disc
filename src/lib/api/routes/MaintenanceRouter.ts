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
     * Stores the flag, then makes every shard apply it: set the status and, when turning it on,
     * notify the channels with a player and end the playback.
     * Body: { enabled: boolean }
     * Response: { enabled: boolean }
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

        try {
            await this.shardManager.broadcastEval((client) => client.maintenanceManager?.apply(client));
        }
        catch (error) {
            // The flag is stored, so a shard that is not ready applies it when it starts
            this.bot.logger.api( `Failed to apply the maintenance mode on every shard: ${error}`);
            return problem(res, {
                status: 502,
                title: 'Maintenance mode not applied everywhere',
                detail: 'The setting was saved, but not every shard could apply it yet. Shards that are not ready apply it when they start.',
                code: 'MAINTENANCE_MODE_NOT_APPLIED',
            });
        }

        return ok(res, { enabled: maintenanceManager.isEnabled() });
    }

    /**
     * POST /api/maintenance/notices
     * Broadcasts a maintenance embed to every channel with an active player.
     * Response: { sentGuildCount: number }
     */
    async #sendNotice(_req: Request, res: Response): Promise<Response> {
        const maintainEmbed = embeds.maintainNotice(this.bot);

        try {
            const sentCounts = await this.shardManager.broadcastEval(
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
                { context: { maintainEmbed } }
            );

            const sentGuildCount = sentCounts.reduce<number>((total, count) => total + count, 0);
            return ok(res, { sentGuildCount });
        }
        catch (error) {
            this.bot.logger.api( `Failed to broadcast maintenance notice: ${error}`);
            return problem(res, {
                status: 503,
                title: 'Maintenance notice failed',
                detail: 'The maintenance broadcast could not be completed.',
                code: 'MAINTENANCE_NOTICE_FAILED',
            });
        }
    }
}
