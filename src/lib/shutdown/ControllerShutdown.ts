import { once } from 'events';
import { setTimeout as delay } from 'timers/promises';

import { withTimeout } from '../../utils/functions/withTimeout.js';

import type { ChildProcess } from 'child_process';
import type { Shard, ShardingManager } from 'discord.js';
import type { ApiServer } from '../api/ApiServer.js';
import type { LocalNodeController } from '../localnode/LocalNodeController.js';
import type { Bot, ShutdownIPCMessage } from '../../@types/index.js';


/**
 * Graceful shutdown of the whole bot, run by the controller process.
 *
 * The order is: stop accepting anything new, shut every shard down, stop the local
 * Lavalink node once no shard needs it anymore, then close the controller itself.
 */
export class ControllerShutdown {
    /** A repeated signal within this time is one request that arrived twice, as `npm` forwards signals */
    private static readonly REPEAT_WINDOW = 1_000;
    private static readonly SHARD_TIMEOUT = 12_000;
    private static readonly RESEND_INTERVAL = 1_000;
    private static readonly TIMEOUT = 22_000;

    readonly #bot: Bot;
    readonly #shardManager: ShardingManager;
    readonly #localNodeController: LocalNodeController;

    #apiServer: ApiServer | null;
    #startedAt: number | null;

    public constructor(bot: Bot, shardManager: ShardingManager, localNodeController: LocalNodeController) {
        this.#bot = bot;
        this.#shardManager = shardManager;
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
     */
    public async start(reason: string): Promise<void> {
        if (this.isActive) {
            return;
        }
        this.#startedAt = Date.now();

        this.#bot.logger.shard(`[Shutdown] Shutting down (${reason}) ...`);

        setTimeout(() => void this.#forceExit('timed out'), ControllerShutdown.TIMEOUT);

        this.#shardManager.respawn = false;
        this.#localNodeController.disableStart();
        this.#apiServer?.close();

        const results = await Promise.all([...this.#shardManager.shards.values()].map((shard) => this.#stopShard(shard)));
        let clean = results.every(Boolean);

        try {
            if (this.#localNodeController.isProcessActive()) {
                await this.#localNodeController.stop();
            }
        } catch (error) {
            clean = false;
            this.#bot.logger.shard(`[Shutdown] Failed to stop the local Lavalink node: ${error}`);
        }

        this.#bot.databaseManager?.close();
        this.#bot.logger.shard('[Shutdown] Bot closed.');

        await this.#exit(clean ? 0 : 1);
    }

    #handleSignal(signal: string): void {
        if (this.#startedAt === null) {
            void this.start(signal);
        }
        else if (Date.now() - this.#startedAt >= ControllerShutdown.REPEAT_WINDOW) {
            void this.#forceExit(`${signal} received again`);
        }
    }

    /**
     * Ask a shard to shut down and wait for its process to end
     *
     * @returns `false` when it had to be killed or did not close cleanly
     */
    async #stopShard(shard: Shard): Promise<boolean> {
        const child = shard.process;
        if (!child) {
            return true;
        }

        const request = (): void => {
            if (child.connected) {
                const message: ShutdownIPCMessage = { type: 'SHUTDOWN' };
                child.send(message, () => {});
            }
        };

        // A shard that is still starting has no listener yet and misses the first request
        const resend = setInterval(request, ControllerShutdown.RESEND_INTERVAL);
        let killed = false;
        const timeout = setTimeout(() => {
            killed = true;
            this.#bot.logger.shard(`[Shutdown] Shard ${shard.id} did not close in time, killing it`);
            child.kill('SIGKILL');
        }, ControllerShutdown.SHARD_TIMEOUT);

        const exited = once(child, 'exit') as Promise<[number | null, NodeJS.Signals | null]>;
        request();
        const [code, signal] = await exited;

        clearInterval(resend);
        clearTimeout(timeout);

        // Read the log messages the shard sent right before it exited
        if (child.connected) {
            await withTimeout(once(child, 'disconnect'), 500).catch(() => {});
        }

        // A shard only dies of a stop signal before it listens for them, when it has nothing to save yet
        return !killed && (code === 0 || signal === 'SIGINT' || signal === 'SIGTERM' || signal === 'SIGHUP');
    }

    async #forceExit(reason: string): Promise<void> {
        this.#bot.logger.shard(`[Shutdown] Forcing exit: ${reason}`);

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
