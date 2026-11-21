import { GatewayIntentBits } from 'discord.js';
import { sysusage } from '../../../utils/functions/sysusage.js';
import { uptime } from '../../../utils/functions/uptime.js';
import { ShardOperationError } from '../../shard/ShardSupervisor.js';
import { ok, problem } from '../http.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';
import type { ShardInfo } from '../../../@types/index.js';


// String union of all valid Gateway Intent names, derived from the discord.js enum.
type IntentName = keyof typeof GatewayIntentBits;

// Privileged intents as defined by the Discord API.
const PRIVILEGED_INTENTS = new Set<string>(
    ['GuildPresences', 'GuildMembers', 'MessageContent'] satisfies IntentName[],
);

// The privileged intents that Music Disc may use.
// Any enabled privileged intent outside this set triggers a warning.
const BOT_PRIVILEGED_INTENTS = new Set<string>(
    ['MessageContent'] satisfies IntentName[],
);

/**
 * Handles bot information routes:
 *   GET /api/bot         - System information and statistics
 *   GET /api/bot/runtime - Real-time system status (CPU, RAM, ping, etc.)
 *   GET /api/bot/intents - Gateway intent configuration and requirement check
 *   GET /api/bot/track-failures - Tracks that failed to play, newest first
 */
export class BotInfoRouter extends BaseRouter {
    constructor(...args: ConstructorParameters<typeof BaseRouter>) {
        super(...args);
        this.registerRoutes();
    }

    protected registerRoutes(): void {
        this.router.get('/', this.#summary.bind(this));
        this.router.get('/runtime', this.#runtime.bind(this));
        this.router.get('/intents', this.#intents.bind(this));
        this.router.get('/track-failures', this.#trackFailures.bind(this));
    }

    /**
     * GET /api/bot/track-failures
     * Returns the failures counted since the bot started and the latest of them.
     */
    #trackFailures(_req: Request, res: Response): Response {
        return ok(res, {
            since: new Date(this.bot.sysInfo.startupTime).toISOString(),
            ...this.shardSupervisor.trackFailures,
        });
    }

    /**
     * GET /api/bot
     * Returns static system info and the guild counts the shards reported last.
     * A shard that has not reported yet counts as `null`.
     */
    #summary(_req: Request, res: Response): Response {
        const perShard = this.shardSupervisor.list().map((shard) => shard.stats?.guilds ?? null);
        const total = perShard.reduce<number>((sum, count) => sum + (count ?? 0), 0);

        return ok(res, {
            name: this.bot.config.bot.name,
            startupTime: new Date(this.bot.sysInfo.startupTime).toISOString(),
            versions: {
                bot: this.bot.sysInfo.bot_version,
                node: this.bot.sysInfo.node_version,
                discordJs: this.bot.sysInfo.dc_version,
                lavashark: this.bot.sysInfo.shark_version,
            },
            environment: {
                os: this.bot.sysInfo.os_version,
                cpu: this.bot.sysInfo.cpu,
            },
            guilds: {
                total,
                perShard,
            },
            i18n: {
                defaultLocale: this.bot.config.bot.i18n.defaultLocale,
            },
        });
    }

    /**
     * GET /api/bot/runtime
     * Returns real-time system status including CPU, RAM, heap, and what the running shards reported.
     * The ping is -1 and the player count is `null` for a shard that is not running.
     */
    async #runtime(_req: Request, res: Response): Promise<Response> {
        const shards = this.shardSupervisor.list();
        const isRunning = (shard: ShardInfo): boolean => shard.status === 'ready' || shard.status === 'reconnecting';

        const ping = shards.map((shard) => (isRunning(shard) ? shard.stats?.ping ?? -1 : -1));
        const perShard = shards.map((shard) => (isRunning(shard) ? shard.stats?.players.total ?? null : null));
        const total = perShard.reduce<number>((sum, count) => sum + (count ?? 0), 0);

        return ok(res, {
            load: await sysusage.cpu(this.log),
            memory: sysusage.ram(),
            heap: sysusage.heap(),
            uptime: uptime(this.bot.sysInfo.startupTime),
            ping: {
                gateway: ping,
            },
            players: {
                total,
                perShard,
            },
        });
    }

    /**
     * GET /api/bot/intents
     * Returns gateway intent configuration: configured intents vs. Music Disc requirements.
     * Warns if any privileged intents are enabled but not required.
     */
    async #intents(_req: Request, res: Response): Promise<Response> {
        // Intents are configured identically on every shard — ask any running one.
        let configuredIntents: string[];
        try {
            configuredIntents = await this.shardSupervisor.evalOnAny((client) => {
                return client.options.intents.toArray() as string[];
            });
        }
        catch (error) {
            this.log.error('Failed to fetch the intents from the shard', error);
            return problem(res, {
                status: 503,
                title: 'Intents unavailable',
                detail: error instanceof ShardOperationError
                    ? 'No shard is running to ask for the intent configuration.'
                    : 'Failed to retrieve intent configuration from the bot.',
                code: 'INTENTS_UNAVAILABLE',
            });
        }

        const configuredSet = new Set(configuredIntents);

        // Define what Music Disc requires based on current config
        const requiredIntents = new Set<string>(['Guilds', 'GuildVoiceStates'] satisfies IntentName[]);
        if (this.bot.config.bot.textCommand) {
            requiredIntents.add('GuildMessages' satisfies IntentName);
            requiredIntents.add('MessageContent' satisfies IntentName);
        }

        // Standard (non-privileged) intents: union of configured and required
        const standardNames = new Set<string>();
        for (const name of configuredSet) {
            if (!PRIVILEGED_INTENTS.has(name)) standardNames.add(name);
        }
        for (const name of requiredIntents) {
            if (!PRIVILEGED_INTENTS.has(name)) standardNames.add(name);
        }

        const standardIntents = [...standardNames]
            .map((name) => ({
                name,
                required: requiredIntents.has(name),
                enabled: configuredSet.has(name),
            }))
            .sort((a, b) => {
                if (a.required !== b.required) return a.required ? -1 : 1;
                return a.name.localeCompare(b.name);
            });

        // Privileged intents: always include all known ones for a complete picture
        const privilegedIntents = [...PRIVILEGED_INTENTS]
            .map((name) => ({
                name,
                required: requiredIntents.has(name),
                enabled: configuredSet.has(name),
            }))
            .sort((a, b) => {
                if (a.required !== b.required) return a.required ? -1 : 1;
                return a.name.localeCompare(b.name);
            });

        // Warn if any privileged intent is enabled that this bot never uses
        const hasExtraPrivileged = [...configuredSet].some(
            (intent) => PRIVILEGED_INTENTS.has(intent) && !BOT_PRIVILEGED_INTENTS.has(intent),
        );

        return ok(res, { standard: standardIntents, privileged: privilegedIntents, hasExtraPrivileged });
    }
}
