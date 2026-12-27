/**
 * Lifecycle state of a shard, as the controller sees it.
 * A restart goes through `stopping` and `starting` to `ready`.
 */
export type ShardStatus = 'starting' | 'ready' | 'reconnecting' | 'stopping' | 'stopped' | 'crashed';

export type ShardEventType =
    | 'spawn'
    | 'ready'
    | 'reconnecting'
    | 'resume'
    | 'exit'
    | 'restart'
    | 'stop'
    | 'operation-failed'
    | 'unresponsive'
    | 'recovered'
    | 'crashed';

export interface ShardEvent {
    /** ISO time */
    at: string;
    type: ShardEventType;
    detail?: string;
}

export interface ShardExit {
    code: number | null;
    signal: string | null;
    /** ISO time */
    at: string;
    /** Whether the controller asked the shard to stop */
    expected: boolean;
}

/**
 * What a shard reports about itself
 */
export interface ShardStats {
    /** Gateway ping in ms, -1 until the first heartbeat is answered */
    ping: number;
    guilds: number;
    players: {
        total: number;
        playing: number;
    };
    /** In bytes */
    memory: {
        rss: number;
        heapUsed: number;
    };
    /** Of one core, so it can pass 100 */
    cpuPercent: number;
    /** Delay of the event loop since the last report, in ms */
    eventLoop: {
        p99Ms: number;
        maxMs: number;
    };
    /** Time since the client was ready */
    uptimeMs: number;
}

export interface ShardInfo {
    id: number;
    status: ShardStatus;
    /** The process is running but has not reported for a while */
    unresponsive: boolean;
    pid: number | null;
    /** ISO time the current process was started */
    startedAt: string | null;
    /** How many times the process was started again since the controller started */
    restarts: number;
    /** ISO time of the latest report of the current process */
    lastHeartbeatAt: string | null;
    /** The latest report; the one of the last process while the new one has not reported yet */
    stats: ShardStats | null;
    lastExit: ShardExit | null;
}

/**
 * Message a shard sends to the controller over IPC every few seconds
 */
export interface ShardStatsIPCMessage {
    type: 'SHARD_STATS';
    /** The bot user, the same on every shard */
    userId: string | null;
    stats: ShardStats;
}

/**
 * Message a shard sends to ask for the totals over all shards
 */
export interface ShardSummaryRequestIPCMessage {
    type: 'SHARD_SUMMARY_REQUEST';
    requestId: string;
}

export interface ShardSummary {
    guilds: number;
    players: number;
}

export interface ShardSummaryResponseIPCMessage extends ShardSummary {
    type: 'SHARD_SUMMARY_RESPONSE';
    requestId: string;
}

export type ShardOperationType = 'restart' | 'rolling-restart' | 'stop';

export interface ShardOperation {
    type: ShardOperationType;
    shardIds: number[];
    /** The shard the operation is working on */
    current: number | null;
    completed: number;
    state: 'running' | 'done' | 'failed';
    error?: string;
}

export interface GatewayInfo {
    /** Shard count Discord recommends */
    recommendedShards: number;
    /** Shard count this bot runs with */
    currentShards: number;
    sessionStart: {
        total: number;
        remaining: number;
        /** ISO time the remaining count resets */
        resetAt: string;
        maxConcurrency: number;
    };
}

export type ShardOperationErrorCode =
    | 'SHARD_NOT_FOUND'
    | 'SHARD_OPERATION_IN_PROGRESS'
    | 'SHARD_NOT_RUNNING'
    | 'SESSION_LIMIT_LOW'
    | 'SHARD_OFFLINE'
    | 'BOT_SHUTTING_DOWN';

/**
 * What a script run on several shards brings back
 */
export interface ShardEvalResult<Value> {
    /** One value per shard that answered, ordered by shard id */
    results: Array<{ shardId: number; value: Value }>;
    /** Shards that were not asked, because they are not running, or that did not answer in time */
    offlineShardIds: number[];
    /** Shards the script failed on */
    failedShardIds: number[];
}
