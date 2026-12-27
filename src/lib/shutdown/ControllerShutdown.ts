import { setTimeout as delay } from 'timers/promises';

import { withTimeout } from '../../utils/functions/withTimeout.js';

import type { Logger } from '../logger/Logger.js';
import type { ChildProcess } from 'child_process';
import type { ShardingManager } from 'discord.js';
import type { ApiServer } from '../api/ApiServer.js';
import type { LocalNodeController } from '../localnode/LocalNodeController.js';
import type { ShardSupervisor } from '../shard/ShardSupervisor.js';
import type { BaseBot } from '../../@types/index.js';


/**
 * Graceful shutdown of the whole bot, run by the controller process.
 *
 * The order is: stop accepting anything new, shut every shard down, stop the local
 * Lavalink node once no shard needs it anymore, then close the controller itself.
 */
export class ControllerShutdown {
    /** A repeated signal within this time is one request that arrived twice, as `npm` forwards signals */
    private static readonly REPEAT_WINDOW = 1_000;
    private static readonly TIMEOUT = 22_000;

    readonly #log: Logger;
    readonly #bot: BaseBot;
    readonly #shardManager: ShardingManager;
    readonly #shardSupervisor: ShardSupervisor;
    readonly #localNodeController: LocalNodeController;

    #apiServer: ApiServer | null;
    #startedAt: number | null;

    public constructor(
        bot: BaseBot,
        shardManager: ShardingManager,
        shardSupervisor: ShardSupervisor,
        localNodeController: LocalNodeController
    ) {
        this.#bot = bot;
        this.#log = bot.logger.child('Shutdown');
        this.#shardManager = shardManager;
        this.#shardSupervisor = shardSupervisor;
        this.#localNodeController = localNodeController;
        this.#apiServer = null;
        this.#startedAt = null;
    }

    /**
     * Whether the bot is shutting down. The startup stops where it is then.
     */
    public get isActive(): boolean {
        return this.#startedAt !== null;
    }

    /**
     * Register the signal handlers. Call once, before anything asynchronous starts.
     * A signal shuts the bot down, another one forces it to exit at once.
     */
    public listen(): void {
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
            process.on(signal, () => this.#handleSignal(signal));
        }

        // A shard that is spawned during the shutdown has nothing to save
        this.#shardManager.on('shardCreate', (shard) => {
            shard.on('spawn', (child) => {
                if (this.isActive) {
                    (child as ChildProcess).kill('SIGKILL');
                }
            });
        });
    }

    /**
     * Set the dashboard server to close on shutdown
     */
    public setApiServer(apiServer: ApiServer): void {
        this.#apiServer = apiServer;

        if (this.isActive) {
            apiServer.close();
        }
    }

    /**
     * Shut the bot down and end the process. Further calls do nothing.
     * The exit code is 1 when a part did not close cleanly.
     *
     * @param {string} reason - What started the shutdown, for the log
     * @param {number} exitCode - The exit code when every part closed cleanly
     */
    public async start(reason: string, exitCode: number = 0): Promise<void> {
        if (this.isActive) {
            return;
        }
        this.#startedAt = Date.now();

        this.#log.info('Shutting down', { reason });

        setTimeout(() => void this.#forceExit('timed out'), ControllerShutdown.TIMEOUT);

        this.#localNodeController.disableStart();
        this.#apiServer?.close();

        let clean = await this.#shardSupervisor.stopAll();

        try {
            if (this.#localNodeController.isProcessActive()) {
                await this.#localNodeController.stop();
            }
        } catch (error) {
            clean = false;
            this.#log.error('Failed to stop the local Lavalink node', error);
        }

        this.#bot.databaseManager.close();
        this.#log.info('Bot closed');

        await this.#exit(clean ? exitCode : 1);
    }

    #handleSignal(signal: string): void {
        if (this.#startedAt === null) {
            void this.start(signal);
        }
        else if (Date.now() - this.#startedAt >= ControllerShutdown.REPEAT_WINDOW) {
            void this.#forceExit(`${signal} received again`);
        }
    }

    async #forceExit(reason: string): Promise<void> {
        this.#log.warn('Forcing exit', { reason });

        for (const shard of this.#shardManager.shards.values()) {
            shard.process?.kill('SIGKILL');
        }
        this.#localNodeController.kill();

        // Give the line above a moment to reach the log file
        await Promise.race([this.#bot.logger.flush(), delay(500)]);
        process.exit(1);
    }

    async #exit(code: number): Promise<void> {
        await withTimeout(this.#bot.logger.flush(), 1_000).catch(() => {});
        process.exit(code);
    }
}
