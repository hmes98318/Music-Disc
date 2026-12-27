import { once } from 'events';
import { setTimeout as delay } from 'timers/promises';

import { REST, Routes } from 'discord.js';

import { TimeoutError, withTimeout } from '../../utils/functions/withTimeout.js';
import { isShardStatsMessage, isShardSummaryRequest, isShardTrackFailureMessage } from './ShardMessages.js';
import { ShardRecord } from './ShardRecord.js';
import { TrackFailureStore } from './TrackFailureStore.js';

import type { Logger } from '../logger/Logger.js';
import type { ChildProcess } from 'child_process';
import type { Client, RESTGetAPIGatewayBotResult, Serialized, Shard, ShardingManager } from 'discord.js';
import type {
    BaseBot,
    TrackFailureSummary,
    GatewayInfo,
    ShardEvalResult,
    ShardEvent,
    ShardInfo,
    ShardOperation,
    ShardOperationErrorCode,
    ShardOperationType,
    ShardSummary,
    ShardSummaryResponseIPCMessage,
    ShutdownIPCMessage,
} from '../../@types/index.js';


/**
 * An operation on a shard that cannot be done now. `code` tells the caller why.
 */
export class ShardOperationError extends Error {
    public readonly code: ShardOperationErrorCode;

    public constructor(code: ShardOperationErrorCode, message: string) {
        super(message);
        this.name = 'ShardOperationError';
        this.code = code;
    }
}


/**
 * Runs the shard processes: tracks their state, stops, starts and restarts them, and brings
 * a crashed one back. The shards are never respawned by discord.js (`respawn: false`):
 * `Shard.kill()` and `Shard.respawn()` do not wait for the old process to end, so a shard could
 * run twice, and an immediate respawn without a limit could burn the daily IDENTIFY allowance.
 *
 * Operations (restart, stop) run one at a time. They return as soon as they are accepted and
 * go on in the background; `operation` tells how they are doing.
 */
export class ShardSupervisor {
    private static readonly READY_TIMEOUT = 60_000;
    private static readonly STOP_TIMEOUT = 12_000;
    /** A shard that is still starting has no listener yet and misses the first stop request */
    private static readonly RESEND_INTERVAL = 1_000;
    /** At most one IDENTIFY per 5 seconds for a bucket; this is the discord.js default spawn delay */
    private static readonly ROLLING_DELAY = 5_500;
    private static readonly CRASH_BACKOFF = [5_000, 10_000, 20_000];
    private static readonly CRASH_WINDOW = 10 * 60_000;
    /** A shard reports every 10 seconds; one that stays away for three reports is stuck */
    private static readonly HEARTBEAT_TIMEOUT = 30_000;
    private static readonly SWEEP_INTERVAL = 5_000;
    private static readonly EVAL_TIMEOUT = 5_000;
    private static readonly GATEWAY_CACHE = 60_000;
    /** After a failed request Discord is not asked again for this long, so a poll does not wait for it every time */
    private static readonly GATEWAY_RETRY = 10_000;
    private static readonly GATEWAY_TIMEOUT = 5_000;
    /** Session starts that stay unused when restarting, for the crash respawns and a start of the whole bot */
    private static readonly SESSION_MARGIN = 10;

    readonly #log: Logger;
    readonly #manager: ShardingManager;
    readonly #records: Map<number, ShardRecord>;
    readonly #trackFailures: TrackFailureStore;
    readonly #shutdown: AbortController;

    #operation: ShardOperation | null;
    #busy: boolean;
    #sweepTimer: NodeJS.Timeout | null;
    #gateway: { info: GatewayInfo; fetchedAt: number } | null;
    #gatewayFailedAt: number | null;
    #gatewayRequest: Promise<GatewayInfo | null> | null;

    public constructor(bot: BaseBot, manager: ShardingManager) {
        this.#log = bot.logger.child('Shard');
        this.#manager = manager;
        this.#records = new Map();
        this.#trackFailures = new TrackFailureStore();
        this.#shutdown = new AbortController();
        this.#operation = null;
        this.#busy = false;
        this.#sweepTimer = null;
        this.#gateway = null;
        this.#gatewayFailedAt = null;
        this.#gatewayRequest = null;
    }

    /**
     * Start tracking the shards the manager creates. Call once, before the shards are spawned.
     */
    public attach(): void {
        this.#manager.on('shardCreate', (shard) => this.#track(shard));

        this.#sweepTimer = setInterval(() => this.#sweep(), ShardSupervisor.SWEEP_INTERVAL);
        this.#sweepTimer.unref();
    }

    /**
     * Whether the bot is shutting down. Nothing is started anymore then.
     */
    public get isShuttingDown(): boolean {
        return this.#shutdown.signal.aborted;
    }

    /**
     * The latest operation, which is still running or the way the last one ended. `null` before the first one.
     */
    public get operation(): ShardOperation | null {
        return this.#operation === null ? null : ShardSupervisor.#copy(this.#operation);
    }

    /**
     * The bot user, as the shards report it. `null` until a shard has reported.
     */
    public get botUserId(): string | null {
        for (const record of this.#records.values()) {
            if (record.userId) {
                return record.userId;
            }
        }

        return null;
    }

    /**
     * The tracks that failed to play, as the shards reported them
     */
    public get trackFailures(): TrackFailureSummary {
        return this.#trackFailures.summary;
    }

    /**
     * Servers and players over all shards, from their latest reports
     */
    public get totals(): ShardSummary {
        let guilds = 0;
        let players = 0;

        for (const record of this.#records.values()) {
            guilds += record.stats?.guilds ?? 0;

            // The players of a shard that is not running are gone
            if (this.#isLive(record)) {
                players += record.stats?.players.total ?? 0;
            }
        }

        return { guilds, players };
    }

    /**
     * The state of every shard, ordered by id
     */
    public list(): ShardInfo[] {
        return [...this.#records.values()]
            .sort((left, right) => left.id - right.id)
            .map((record) => record.snapshot());
    }

    /**
     * The state of one shard, or `null` when there is no such shard
     */
    public get(shardId: number): ShardInfo | null {
        return this.#records.get(shardId)?.snapshot() ?? null;
    }

    /**
     * The history of one shard, oldest first, or `null` when there is no such shard
     */
    public getEvents(shardId: number): ShardEvent[] | null {
        return this.#records.get(shardId)?.events ?? null;
    }

    /**
     * The shard a guild belongs to, as Discord assigns it
     */
    public shardOf(guildId: string): number {
        const total = this.#manager.totalShards;
        if (typeof total !== 'number') {
            throw new Error('The shards have not been spawned yet.');
        }

        return Number((BigInt(guildId) >> BigInt(22)) % BigInt(total));
    }

    /**
     * Run a script on one shard, in the context of its client. The function is sent as text,
     * so it cannot use anything outside itself; `context` is how values get in.
     *
     * @throws {ShardOperationError} `SHARD_OFFLINE` when the shard is not running or does not answer in time
     */
    public async evalOn<Result, Context = undefined>(
        shardId: number,
        fn: (client: Client<true>, context: Serialized<Context>) => Result,
        context?: Context
    ): Promise<Awaited<Result>> {
        const { shard, record } = this.#require(shardId);

        if (!this.#isReachable(shard, record)) {
            throw new ShardOperationError('SHARD_OFFLINE', `Shard ${shardId} is offline.`);
        }

        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- absent only for a script that reads none, but discord.js requires the argument
        const argument = context as Context;

        try {
            return await withTimeout(shard.eval(fn, argument), ShardSupervisor.EVAL_TIMEOUT);
        } catch (error) {
            if (error instanceof TimeoutError) {
                throw new ShardOperationError('SHARD_OFFLINE', `Shard ${shardId} did not answer in time.`);
            }
            throw error;
        }
    }

    /**
     * Run a script on the lowest shard that is running, for what every shard knows alike.
     *
     * @throws {ShardOperationError} `SHARD_OFFLINE` when no shard is running
     */
    public async evalOnAny<Result, Context = undefined>(
        fn: (client: Client<true>, context: Serialized<Context>) => Result,
        context?: Context
    ): Promise<Awaited<Result>> {
        for (const shardId of this.#shardIds()) {
            try {
                return await this.evalOn(shardId, fn, context);
            } catch (error) {
                if (!(error instanceof ShardOperationError && error.code === 'SHARD_OFFLINE')) {
                    throw error;
                }
            }
        }

        throw new ShardOperationError('SHARD_OFFLINE', 'No shard is running.');
    }

    /**
     * Run a script on every shard, or on the given ones, that is running. A shard that is not running,
     * or does not answer in time, is reported in `offlineShardIds` and does not fail the rest.
     */
    public async evalAll<Result, Context = undefined>(
        fn: (client: Client<true>, context: Serialized<Context>) => Result,
        context?: Context,
        shardIds: number[] = this.#shardIds()
    ): Promise<ShardEvalResult<Awaited<Result>>> {
        const outcome: ShardEvalResult<Awaited<Result>> = { results: [], offlineShardIds: [], failedShardIds: [] };

        await Promise.all(shardIds.map(async (shardId) => {
            try {
                outcome.results.push({ shardId, value: await this.evalOn(shardId, fn, context) });
            } catch (error) {
                if (error instanceof ShardOperationError && error.code === 'SHARD_OFFLINE') {
                    outcome.offlineShardIds.push(shardId);
                } else {
                    outcome.failedShardIds.push(shardId);
                    this.#log.warn('A script failed on a shard', { shard: shardId, reason: String(error) });
                }
            }
        }));

        outcome.results.sort((left, right) => left.shardId - right.shardId);
        outcome.offlineShardIds.sort((left, right) => left - right);
        outcome.failedShardIds.sort((left, right) => left - right);

        return outcome;
    }

    /**
     * What Discord says about the gateway: the recommended shard count and the session starts left.
     * Cached for a minute. `null` when Discord cannot be reached, which is not tried again for a few seconds.
     */
    public async getGatewayInfo(): Promise<GatewayInfo | null> {
        const cached = this.#gateway;
        if (cached && Date.now() - cached.fetchedAt < ShardSupervisor.GATEWAY_CACHE) {
            return cached.info;
        }

        if (this.#gatewayFailedAt !== null && Date.now() - this.#gatewayFailedAt < ShardSupervisor.GATEWAY_RETRY) {
            return null;
        }

        // Requests that come while one is out share its answer
        this.#gatewayRequest ??= this.#loadGatewayInfo().finally(() => {
            this.#gatewayRequest = null;
        });

        return this.#gatewayRequest;
    }

    /**
     * Restart a shard: stop its process, wait for it to end, then start a new one.
     * A shard that is not running (stopped or crashed) is started.
     *
     * @throws {ShardOperationError} When the shard does not exist, another operation runs,
     * the bot is shutting down or the session starts of the day are nearly used up
     */
    public async restart(shardId: number): Promise<ShardOperation> {
        return this.#accept('restart', [shardId]);
    }

    /**
     * Restart every shard, one after the other. The rest is left alone when one does not come back.
     *
     * @throws {ShardOperationError} Like {@link ShardSupervisor.restart}
     */
    public async restartAll(): Promise<ShardOperation> {
        return this.#accept('rolling-restart', this.#shardIds());
    }

    /**
     * Stop a shard. It stays stopped until it is restarted.
     *
     * @throws {ShardOperationError} When the shard does not exist or is not running,
     * another operation runs or the bot is shutting down
     */
    public async stop(shardId: number): Promise<ShardOperation> {
        const { shard, record } = this.#require(shardId);
        if (!shard.process && !record.respawnTimer) {
            throw new ShardOperationError('SHARD_NOT_RUNNING', `Shard ${shardId} is not running.`);
        }

        return this.#accept('stop', [shardId]);
    }

    /**
     * Stop every shard and wait for the processes to end. Nothing is started afterwards.
     *
     * @returns `false` when a shard had to be killed or did not close cleanly
     */
    public async stopAll(): Promise<boolean> {
        this.#shutdown.abort();

        if (this.#sweepTimer) {
            clearInterval(this.#sweepTimer);
            this.#sweepTimer = null;
        }

        for (const record of this.#records.values()) {
            this.#clearRespawn(record);
        }

        const results = await Promise.all([...this.#manager.shards.values()].map(async (shard) => {
            const record = this.#records.get(shard.id);
            if (!record) {
                return true;
            }

            if (shard.process) {
                record.status = 'stopping';
            }
            const clean = await this.#stopProcess(shard, record);
            record.status = 'stopped';

            return clean;
        }));

        return results.every(Boolean);
    }

    /**
     * Ask Discord for the gateway info. Override to answer without Discord.
     *
     * @throws {Error} When the request fails or the manager has no token
     */
    protected async fetchGatewayInfo(): Promise<GatewayInfo> {
        if (!this.#manager.token) {
            throw new Error('The sharding manager has no token');
        }

        const rest = new REST({ version: '10' }).setToken(this.#manager.token);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the documented response of this route
        const response = rest.get(Routes.gatewayBot()) as Promise<RESTGetAPIGatewayBotResult>;
        const gateway = await withTimeout(response, ShardSupervisor.GATEWAY_TIMEOUT);

        return {
            recommendedShards: gateway.shards,
            currentShards: Number(this.#manager.totalShards),
            sessionStart: {
                total: gateway.session_start_limit.total,
                remaining: gateway.session_start_limit.remaining,
                resetAt: new Date(Date.now() + gateway.session_start_limit.reset_after).toISOString(),
                maxConcurrency: gateway.session_start_limit.max_concurrency
            }
        };
    }

    static #copy(operation: ShardOperation): ShardOperation {
        return { ...operation, shardIds: [...operation.shardIds] };
    }

    async #loadGatewayInfo(): Promise<GatewayInfo | null> {
        try {
            const info = await this.fetchGatewayInfo();
            this.#gateway = { info, fetchedAt: Date.now() };
            this.#gatewayFailedAt = null;

            return info;
        } catch (error) {
            this.#gatewayFailedAt = Date.now();
            this.#log.warn('Failed to get the gateway info', { reason: String(error) });
            return null;
        }
    }

    /**
     * Take the lock, check what can be checked now, and run the operation in the background
     */
    async #accept(type: ShardOperationType, shardIds: number[]): Promise<ShardOperation> {
        if (this.isShuttingDown) {
            throw new ShardOperationError('BOT_SHUTTING_DOWN', 'The bot is shutting down.');
        }

        for (const shardId of shardIds) {
            this.#require(shardId);
        }

        if (this.#busy) {
            throw new ShardOperationError('SHARD_OPERATION_IN_PROGRESS', 'Another shard operation is still running.');
        }

        this.#busy = true;
        try {
            if (type !== 'stop') {
                await this.#checkSessionLimit(shardIds.length);
            }
        } catch (error) {
            this.#busy = false;
            throw error;
        }

        const operation: ShardOperation = { type, shardIds, current: null, completed: 0, state: 'running' };
        this.#operation = operation;

        void this.#run(operation);

        return ShardSupervisor.#copy(operation);
    }

    async #run(operation: ShardOperation): Promise<void> {
        try {
            for (const [index, shardId] of operation.shardIds.entries()) {
                if (index > 0) {
                    await delay(ShardSupervisor.ROLLING_DELAY, undefined, { signal: this.#shutdown.signal });
                }

                operation.current = shardId;
                if (operation.type === 'stop') {
                    await this.#stopOne(shardId);
                } else {
                    await this.#restartOne(shardId);
                }
                operation.completed++;
            }

            operation.state = 'done';
        } catch (error) {
            operation.state = 'failed';
            operation.error = this.isShuttingDown ? 'The bot is shutting down.' : `${error instanceof Error ? error.message : error}`;

            if (operation.current !== null) {
                this.#records.get(operation.current)?.addEvent('operation-failed', operation.error);
            }
            this.#log.error('Shard operation failed', undefined, {
                operation: operation.type,
                shard: operation.current,
                reason: operation.error
            });
        } finally {
            operation.current = null;
            this.#busy = false;
        }
    }

    async #restartOne(shardId: number): Promise<void> {
        const { shard, record } = this.#require(shardId);

        this.#log.info('Restarting a shard', { shard: shardId });
        record.addEvent('restart');

        this.#clearRespawn(record);
        record.crashTimes = [];

        if (shard.process) {
            record.status = 'stopping';
            await this.#stopProcess(shard, record);
        }

        // The shutdown may have begun while the old process was closing
        if (this.isShuttingDown) {
            throw new Error('The bot is shutting down.');
        }

        await this.#spawn(shard, record);
    }

    async #stopOne(shardId: number): Promise<void> {
        const { shard, record } = this.#require(shardId);

        this.#log.info('Stopping a shard', { shard: shardId });
        record.addEvent('stop');

        this.#clearRespawn(record);

        if (shard.process) {
            record.status = 'stopping';
            await this.#stopProcess(shard, record);
        }

        record.status = 'stopped';
    }

    /**
     * Start the process of a shard and wait until it is ready.
     * A shard that is only slow stays `starting` and becomes ready later; the operation still fails.
     */
    async #spawn(shard: Shard, record: ShardRecord): Promise<void> {
        record.status = 'starting';
        await shard.spawn(ShardSupervisor.READY_TIMEOUT);
    }

    /**
     * Ask the process of a shard to shut down and wait for it to end.
     *
     * @returns `false` when it had to be killed or did not close cleanly
     */
    async #stopProcess(shard: Shard, record: ShardRecord): Promise<boolean> {
        const child = shard.process as ChildProcess | null;
        if (!child) {
            return true;
        }

        record.expectedExit = true;

        const request = (): void => {
            if (child.connected) {
                const message: ShutdownIPCMessage = { type: 'SHUTDOWN' };
                child.send(message, () => {});
            }
        };

        const resend = setInterval(request, ShardSupervisor.RESEND_INTERVAL);
        let killed = false;
        const timeout = setTimeout(() => {
            killed = true;
            this.#log.warn('Shard did not close in time, killing it', { shard: shard.id });
            child.kill('SIGKILL');
        }, ShardSupervisor.STOP_TIMEOUT);

        const exited = once(child, 'exit');
        request();
        const [code, signal]: unknown[] = await exited;

        clearInterval(resend);
        clearTimeout(timeout);

        // Read the log messages the shard sent right before it exited
        if (child.connected) {
            await withTimeout(once(child, 'disconnect'), 500).catch(() => {});
        }

        // A shard only dies of a stop signal before it listens for them, when it has nothing to save yet
        return !killed && (code === 0 || signal === 'SIGINT' || signal === 'SIGTERM' || signal === 'SIGHUP');
    }

    #track(shard: Shard): void {
        const record = new ShardRecord(shard.id);
        this.#records.set(shard.id, record);

        shard.on('spawn', (child) => {
            record.markSpawned('pid' in child ? child.pid ?? null : null);
            record.addEvent('spawn', `pid ${record.pid}`);
        });

        shard.on('ready', () => this.#setLive(record, 'ready', 'ready'));
        shard.on('resume', () => this.#setLive(record, 'ready', 'resume'));
        shard.on('disconnect', () => this.#setLive(record, 'reconnecting', 'reconnecting'));
        shard.on('reconnecting', () => this.#setLive(record, 'reconnecting', 'reconnecting'));
        shard.on('death', (child) => {
            // The shards are processes; only a worker thread has no exit code
            if ('exitCode' in child) this.#onDeath(shard, record, child);
        });
        shard.on('message', (message: unknown) => this.#onMessage(shard, record, message));
    }

    #onMessage(shard: Shard, record: ShardRecord, message: unknown): void {
        if (isShardStatsMessage(message)) {
            record.report(message.userId, message.stats);

            if (record.unresponsive) {
                record.unresponsive = false;
                record.addEvent('recovered');
                this.#log.info('Shard responds again', { shard: shard.id });
            }
        }
        else if (isShardTrackFailureMessage(message)) {
            this.#trackFailures.add(shard.id, message.failure);
        }
        else if (isShardSummaryRequest(message)) {
            const response: ShardSummaryResponseIPCMessage = {
                type: 'SHARD_SUMMARY_RESPONSE',
                requestId: message.requestId,
                ...this.totals
            };

            shard.send(response).catch(() => {});
        }
    }

    /**
     * Flag the shards that stopped reporting, which means their event loop is blocked
     */
    #sweep(): void {
        const now = Date.now();

        for (const record of this.#records.values()) {
            const lastReport = record.lastHeartbeatAt;
            if (record.pid === null || lastReport === null || record.unresponsive) {
                continue;
            }

            if (record.status !== 'ready' && record.status !== 'reconnecting') {
                continue;
            }

            if (now - lastReport > ShardSupervisor.HEARTBEAT_TIMEOUT) {
                const seconds = Math.round((now - lastReport) / 1000);

                record.unresponsive = true;
                record.addEvent('unresponsive', `no report for ${seconds} seconds`);
                this.#log.error('Shard does not respond', undefined, { shard: record.id, secondsSinceReport: seconds });
            }
        }
    }

    /**
     * Follow what the shard reports about its connection. It means nothing while the process is being closed.
     */
    #setLive(record: ShardRecord, status: 'ready' | 'reconnecting', event: 'ready' | 'resume' | 'reconnecting'): void {
        if (record.status !== 'starting' && record.status !== 'ready' && record.status !== 'reconnecting') {
            return;
        }

        if (record.status !== status) {
            record.addEvent(event);
        }
        record.status = status;
    }

    #onDeath(shard: Shard, record: ShardRecord, child: ChildProcess): void {
        const expected = record.expectedExit;
        record.expectedExit = false;
        record.unresponsive = false;
        record.pid = null;
        record.lastExit = {
            code: child.exitCode,
            signal: child.signalCode,
            at: new Date().toISOString(),
            expected
        };
        record.addEvent('exit', `${expected ? 'expected, ' : ''}code ${child.exitCode}, signal ${child.signalCode}`);

        if (expected) {
            return;
        }

        record.status = 'stopped';
        this.#log.warn('Shard exited unexpectedly', { shard: shard.id, code: child.exitCode, signal: child.signalCode });

        if (!this.isShuttingDown) {
            this.#handleCrash(shard, record);
        }
    }

    /**
     * Start a crashed shard again after a pause that grows with every crash, and give up
     * when it keeps crashing, so it does not use up the session starts of the day.
     */
    #handleCrash(shard: Shard, record: ShardRecord): void {
        const now = Date.now();
        record.crashTimes = record.crashTimes.filter((time) => now - time < ShardSupervisor.CRASH_WINDOW);
        record.crashTimes.push(now);

        const backoff = ShardSupervisor.CRASH_BACKOFF[record.crashTimes.length - 1];
        if (backoff === undefined) {
            record.status = 'crashed';
            record.addEvent('crashed', `${record.crashTimes.length} crashes in ${ShardSupervisor.CRASH_WINDOW / 60_000} minutes`);
            this.#log.error('Shard keeps crashing, it is not started again. Restart it from the dashboard', undefined, { shard: shard.id });
            return;
        }

        record.status = 'starting';
        this.#log.info('Starting a shard again', { shard: shard.id, seconds: backoff / 1000 });

        record.respawnTimer = setTimeout(() => {
            record.respawnTimer = null;

            this.#spawn(shard, record).catch((error) => {
                // A process that died is handled by its exit
                if (error?.code !== 'ShardingReadyDied') {
                    this.#log.error('Shard did not become ready after the restart', error, { shard: shard.id });
                }
            });
        }, backoff);
    }

    #clearRespawn(record: ShardRecord): void {
        if (record.respawnTimer) {
            clearTimeout(record.respawnTimer);
            record.respawnTimer = null;
        }
    }

    #shardIds(): number[] {
        return [...this.#records.keys()].sort((left, right) => left - right);
    }

    /**
     * Whether a script can run on the shard: its client is up and the process is not stuck
     */
    #isReachable(shard: Shard, record: ShardRecord): boolean {
        return shard.process !== null && !record.unresponsive && this.#isLive(record);
    }

    #isLive(record: ShardRecord): boolean {
        return record.pid !== null && (record.status === 'ready' || record.status === 'reconnecting');
    }

    #require(shardId: number): { shard: Shard; record: ShardRecord } {
        const shard = this.#manager.shards.get(shardId);
        const record = this.#records.get(shardId);

        if (!shard || !record) {
            throw new ShardOperationError('SHARD_NOT_FOUND', `Shard ${shardId} does not exist.`);
        }

        return { shard, record };
    }

    /**
     * Every start of a process is an IDENTIFY, and Discord resets the token of a bot that uses up its daily allowance.
     * Not knowing the allowance does not stop a restart: when Discord cannot be reached, starting would fail anyway.
     */
    async #checkSessionLimit(starts: number): Promise<void> {
        const info = await this.#loadGatewayInfo();
        if (!info) {
            return;
        }

        const { remaining, resetAt } = info.sessionStart;
        if (remaining < starts + ShardSupervisor.SESSION_MARGIN) {
            throw new ShardOperationError(
                'SESSION_LIMIT_LOW',
                `Only ${remaining} session starts are left until ${resetAt}, which is too few to start ${starts} shard(s).`
            );
        }
    }
}
