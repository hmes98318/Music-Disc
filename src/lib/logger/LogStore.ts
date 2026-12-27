import { LOG_LEVELS } from './Logger.js';

import type { LogRecord, LogSink, LogSource, LogStorePage, LogStoreQuery, StoredLogRecord } from '../../@types/index.js';


/**
 * The latest records of all processes, which the web dashboard reads.
 * Cursors only grow while the process runs; `sourceId` changes when it restarts.
 */
export class LogStore implements LogSink {
    public readonly sourceId: string;

    readonly #capacity: number;
    #records: StoredLogRecord[];
    #cursor: number;

    /**
     * @param {number} capacity - How many records are kept
     * @param {LogRecord[]} initial - Records from before this process started, oldest first
     */
    public constructor(capacity: number = 5_000, initial: readonly LogRecord[] = []) {
        this.sourceId = `${Date.now()}-${process.pid}`;
        this.#capacity = capacity;
        this.#records = [];
        this.#cursor = 0;

        for (const record of initial.slice(-capacity)) {
            this.write(record);
        }
    }

    /** The modules and processes of the stored records, for the filters */
    public get facets(): { scopes: string[]; sources: LogSource[] } {
        return {
            scopes: [...new Set(this.#records.map((record) => record.scope))].sort(),
            sources: [...new Set(this.#records.map((record) => record.source))]
                .sort((left, right) => (left === 'main' ? -1 : right === 'main' ? 1 : left - right))
        };
    }

    public write(record: LogRecord): void {
        this.#records.push({ ...record, cursor: ++this.#cursor });

        if (this.#records.length > this.#capacity) {
            this.#records.shift();
        }
    }

    public flush(): Promise<void> {
        return Promise.resolve();
    }

    /**
     * Get one page of the matching records, the newest first
     */
    public query(query: LogStoreQuery): LogStorePage {
        const matching = this.#records.filter((record) => this.#matches(record, query));
        const { after, before, limit } = query;

        const window = matching.filter((record) =>
            (after === undefined || record.cursor > after) && (before === undefined || record.cursor < before)
        );
        const items = window.slice(-limit).reverse();

        const newestCursor = items[0]?.cursor ?? null;
        const oldestCursor = items.at(-1)?.cursor ?? null;

        return {
            items,
            sourceId: this.sourceId,
            pagination: {
                limit,
                oldestCursor,
                newestCursor,
                // With `after`, older means the records between it and this page
                hasOlder: oldestCursor !== null
                    && matching.some((record) => record.cursor < oldestCursor && (after === undefined || record.cursor > after)),
                hasNewer: newestCursor !== null && matching.some((record) => record.cursor > newestCursor),
                totalItems: matching.length
            }
        };
    }

    #matches(record: StoredLogRecord, { level, source, scope, search }: LogStoreQuery): boolean {
        if (level && LOG_LEVELS.indexOf(record.level) > LOG_LEVELS.indexOf(level)) return false;
        if (source !== undefined && record.source !== source) return false;
        if (scope && record.scope !== scope) return false;
        if (!search) return true;

        const text = [
            record.message,
            ...Object.entries(record.context ?? {}).map(([key, value]) => `${key}=${value}`),
            record.error?.stack ?? record.error?.message ?? ''
        ].join('\n');

        return text.toLowerCase().includes(search.toLowerCase());
    }
}
