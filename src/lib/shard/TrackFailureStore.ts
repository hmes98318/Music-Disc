import type { TrackFailure, TrackFailureRecord, TrackFailureSummary } from '../../@types/index.js';


/**
 * The failed tracks of all shards, kept by the controller so they outlive a shard restart.
 * In memory only: a restart of the bot starts over.
 */
export class TrackFailureStore {
    /** How many of the latest failures are kept */
    public static readonly LIMIT = 100;

    #total: number;
    #aborted: number;
    #items: TrackFailureRecord[];

    public constructor() {
        this.#total = 0;
        this.#aborted = 0;
        this.#items = [];
    }

    /**
     * Keep a failure a shard reported
     */
    public add(shardId: number, failure: TrackFailure): void {
        this.#total += 1;
        if (failure.aborted) {
            this.#aborted += 1;
        }

        this.#items.unshift({ ...failure, shardId });
        this.#items.length = Math.min(this.#items.length, TrackFailureStore.LIMIT);
    }

    public get summary(): TrackFailureSummary {
        return { total: this.#total, aborted: this.#aborted, items: [...this.#items] };
    }
}
