export type LogLevel = 'error' | 'warn' | 'info' | 'debug';

/** The process a record comes from: the controller or a shard id */
export type LogSource = 'main' | number;

/** Values that belong to one record. Keys with `undefined` are left out. */
export type LogContext = Record<string, string | number | boolean | null | undefined>;

export interface LogError {
    name: string;
    message: string;
    stack?: string;
    code?: string | number;
}

export interface LogRecord {
    /** ISO 8601 local time with milliseconds and offset, e.g. `2026-12-22T19:16:21.123+08:00` */
    time: string;
    level: LogLevel;
    source: LogSource;
    scope: string;
    /** A fixed phrase; the values that change are in `context` */
    message: string;
    context?: Record<string, string | number | boolean | null>;
    error?: LogError;
}

/** A destination of log records */
export interface LogSink {
    write(record: LogRecord): void;
    /** Settles once the records written so far have left this sink */
    flush(): Promise<void>;
}

/** Sent from a shard to the controller, which writes the record */
export interface LogRecordIPCMessage {
    type: 'LOG_RECORD';
    record: LogRecord;
}

/** A record with its position in the log store */
export type StoredLogRecord = LogRecord & { cursor: number };

export interface LogStoreQuery {
    limit: number;
    before?: number;
    after?: number;
    /** The least severe level to include */
    level?: LogLevel;
    source?: LogSource;
    scope?: string;
    /** Case-insensitive text looked for in the message, the context and the error */
    search?: string;
}

export interface LogStorePage {
    /** Newest first */
    items: StoredLogRecord[];
    sourceId: string;
    pagination: {
        limit: number;
        oldestCursor: number | null;
        newestCursor: number | null;
        hasOlder: boolean;
        hasNewer: boolean;
        totalItems: number;
    };
}
