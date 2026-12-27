import type { ShardEvent, ShardEventType, ShardExit, ShardInfo, ShardStats, ShardStatus } from '../../@types/index.js';


/**
 * What the controller knows about one shard.
 * The supervisor is the only writer; everything else reads `snapshot()`.
 */
export class ShardRecord {
    private static readonly EVENT_LIMIT = 50;

    public readonly id: number;
    public status: ShardStatus;
    public pid: number | null;
    public startedAt: number | null;
    public restarts: number;
    public lastExit: ShardExit | null;
    public stats: ShardStats | null;
    public userId: string | null;
    public lastHeartbeatAt: number | null;
    /** Set when the process stopped reporting; the supervisor sets and clears it */
    public unresponsive: boolean;

    /** Set while the supervisor stops the process on purpose, so its exit is not a crash */
    public expectedExit: boolean;
    /** Times of the recent unexpected exits */
    public crashTimes: number[];
    /** Pending respawn after a crash */
    public respawnTimer: NodeJS.Timeout | null;

    #events: ShardEvent[];
    #spawnCount: number;

    public constructor(id: number) {
        this.id = id;
        this.status = 'starting';
        this.pid = null;
        this.startedAt = null;
        this.restarts = 0;
        this.lastExit = null;
        this.stats = null;
        this.userId = null;
        this.lastHeartbeatAt = null;
        this.unresponsive = false;
        this.expectedExit = false;
        this.crashTimes = [];
        this.respawnTimer = null;
        this.#events = [];
        this.#spawnCount = 0;
    }

    /**
     * Note that a new process was started
     */
    public markSpawned(pid: number | null): void {
        this.#spawnCount++;
        if (this.#spawnCount > 1) {
            this.restarts++;
        }

        this.pid = pid;
        this.startedAt = Date.now();
        this.lastHeartbeatAt = null;
        this.unresponsive = false;
    }

    /**
     * Take a report of the process
     */
    public report(userId: string | null, stats: ShardStats): void {
        this.userId = userId ?? this.userId;
        this.stats = stats;
        this.lastHeartbeatAt = Date.now();
    }

    /**
     * Add an event to the history, which keeps the latest ones
     */
    public addEvent(type: ShardEventType, detail?: string): void {
        this.#events.push({ at: new Date().toISOString(), type, detail });

        if (this.#events.length > ShardRecord.EVENT_LIMIT) {
            this.#events.shift();
        }
    }

    /**
     * The history, oldest first
     */
    public get events(): ShardEvent[] {
        return [...this.#events];
    }

    public snapshot(): ShardInfo {
        return {
            id: this.id,
            status: this.status,
            unresponsive: this.unresponsive,
            pid: this.pid,
            startedAt: this.startedAt === null ? null : new Date(this.startedAt).toISOString(),
            restarts: this.restarts,
            lastHeartbeatAt: this.lastHeartbeatAt === null ? null : new Date(this.lastHeartbeatAt).toISOString(),
            stats: this.stats,
            lastExit: this.lastExit,
        };
    }
}
