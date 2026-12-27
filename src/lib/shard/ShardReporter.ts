import { monitorEventLoopDelay } from 'perf_hooks';
import { randomUUID } from 'crypto';

import { isShardSummaryResponse } from './ShardMessages.js';

import type { Client } from 'discord.js';
import type {
    ShardStats,
    ShardStatsIPCMessage,
    ShardSummary,
    ShardSummaryRequestIPCMessage,
    ShardTrackFailureIPCMessage,
    TrackFailure
} from '../../@types/index.js';


/**
 * Runs in a shard process: tells the controller how the shard is doing, and asks it for the totals over all shards.
 *
 * The controller cannot ask a shard that is stuck, so the shard reports on its own.
 * A report that stays away tells the controller the event loop of the shard is blocked.
 */
export class ShardReporter {
    private static readonly INTERVAL = 10_000;
    private static readonly SUMMARY_TIMEOUT = 2_000;
    /** Sampling interval of the event loop monitor in ms; every sample includes it, even when nothing blocks */
    private static readonly LOOP_RESOLUTION = 20;

    readonly #client: Client;
    readonly #eventLoop: ReturnType<typeof monitorEventLoopDelay>;

    #timer: NodeJS.Timeout | null;
    #cpuUsage: NodeJS.CpuUsage;
    #cpuAt: bigint;

    public constructor(client: Client) {
        this.#client = client;
        this.#eventLoop = monitorEventLoopDelay({ resolution: ShardReporter.LOOP_RESOLUTION });
        this.#timer = null;
        this.#cpuUsage = process.cpuUsage();
        this.#cpuAt = process.hrtime.bigint();
    }

    /**
     * Report now and then every few seconds. Does nothing outside a sharded process or when already started.
     */
    public start(): void {
        if (this.#timer || typeof process.send !== 'function') {
            return;
        }

        this.#eventLoop.enable();
        this.#timer = setInterval(() => this.#report(), ShardReporter.INTERVAL);
        this.#timer.unref();
        this.#report();
    }

    /**
     * Stop reporting
     */
    public stop(): void {
        if (this.#timer) {
            clearInterval(this.#timer);
            this.#timer = null;
        }

        this.#eventLoop.disable();
    }

    /**
     * Tell the controller about a track that failed. Does nothing outside a sharded process.
     */
    public reportTrackFailure(failure: TrackFailure): void {
        const message: ShardTrackFailureIPCMessage = { type: 'SHARD_TRACK_FAILURE', failure };
        process.send?.(message, () => {});
    }

    /**
     * Ask the controller for the server and player totals over all shards.
     *
     * @returns `null` when the controller does not answer in time
     */
    public requestSummary(): Promise<ShardSummary | null> {
        if (typeof process.send !== 'function') {
            return Promise.resolve(null);
        }

        const requestId = randomUUID();

        return new Promise((resolve) => {
            const finish = (summary: ShardSummary | null): void => {
                clearTimeout(timeout);
                process.off('message', listener);
                resolve(summary);
            };

            const listener = (message: unknown): void => {
                if (isShardSummaryResponse(message) && message.requestId === requestId) {
                    finish({ guilds: message.guilds, players: message.players });
                }
            };

            const timeout = setTimeout(() => finish(null), ShardReporter.SUMMARY_TIMEOUT);
            process.on('message', listener);

            const request: ShardSummaryRequestIPCMessage = { type: 'SHARD_SUMMARY_REQUEST', requestId };
            if (!process.send) {
                finish(null);
                return;
            }
            process.send(request, (error: Error | null) => {
                if (error) finish(null);
            });
        });
    }

    #report(): void {
        const message: ShardStatsIPCMessage = {
            type: 'SHARD_STATS',
            userId: this.#client.user?.id ?? null,
            stats: this.#collect()
        };

        process.send?.(message, () => {});
    }

    #collect(): ShardStats {
        const players = [...this.#client.lavashark.players.values()];
        const memory = process.memoryUsage();

        // `count` is 0 until the first sample, when the other figures mean nothing
        const sampled = this.#eventLoop.count > 0;
        const lateness = (nanoseconds: number): number => Math.max(0, nanoseconds / 1e6 - ShardReporter.LOOP_RESOLUTION);
        const eventLoop = {
            p99Ms: sampled ? lateness(this.#eventLoop.percentile(99)) : 0,
            maxMs: sampled ? lateness(this.#eventLoop.max) : 0
        };
        this.#eventLoop.reset();

        return {
            ping: this.#client.ws.ping,
            guilds: this.#client.guilds.cache.size,
            players: {
                total: players.length,
                playing: players.filter((player) => player.playing && !player.paused).length
            },
            memory: { rss: memory.rss, heapUsed: memory.heapUsed },
            cpuPercent: this.#cpuPercent(),
            eventLoop,
            uptimeMs: this.#client.uptime ?? 0
        };
    }

    #cpuPercent(): number {
        const usage = process.cpuUsage(this.#cpuUsage);
        const now = process.hrtime.bigint();
        const elapsedMicros = Number(now - this.#cpuAt) / 1_000;

        this.#cpuUsage = process.cpuUsage();
        this.#cpuAt = now;

        return elapsedMicros > 0 ? ((usage.user + usage.system) / elapsedMicros) * 100 : 0;
    }
}
