import { formatTimestamp } from './formatTimestamp.js';
import { serializeError } from './serializeError.js';

import type { LogContext, LogError, LogLevel, LogRecord, LogSink, LogSource } from '../../@types/index.js';


/** Levels from the most to the least severe */
export const LOG_LEVELS: readonly LogLevel[] = ['error', 'warn', 'info', 'debug'];

/** Shorter values are not masked, they would replace ordinary words */
const MIN_SECRET_LENGTH = 8;

/** What a logger and all of its children share */
interface LoggerState {
    readonly source: LogSource;
    readonly sinks: readonly LogSink[];
    level: LogLevel;
    secrets: string[];
}


/**
 * The only interface the code logs through. It builds a record and hands it to the sinks of its process.
 */
export class Logger {
    #state: LoggerState;
    readonly #scope: string;

    /**
     * @param {LogSource} source - The process the records come from
     * @param {LogSink[]} sinks - Where the records go
     * @param {string} scope - The module of this logger
     */
    public constructor(source: LogSource, sinks: readonly LogSink[], scope: string = 'Bot') {
        this.#state = { source, sinks, level: 'info', secrets: [] };
        this.#scope = scope;
    }

    /**
     * Get a logger of one module. It shares the level, the secrets and the sinks of this one.
     */
    public child(scope: string): Logger {
        const child = new Logger(this.#state.source, this.#state.sinks, scope);
        child.#state = this.#state;

        return child;
    }

    /**
     * Set the least severe level that is logged
     */
    public setLevel(level: LogLevel): void {
        this.#state.level = level;
    }

    /**
     * Replace these values with `***` in everything logged from now on
     */
    public addSecrets(values: ReadonlyArray<string | null | undefined>): void {
        for (const value of values) {
            if (value && value.length >= MIN_SECRET_LENGTH && !this.#state.secrets.includes(value)) {
                this.#state.secrets.push(value);
            }
        }
    }

    public debug(message: string, context?: LogContext): void {
        this.#log('debug', message, context);
    }

    public info(message: string, context?: LogContext): void {
        this.#log('info', message, context);
    }

    public warn(message: string, context?: LogContext): void {
        this.#log('warn', message, context);
    }

    /**
     * Log a failed operation
     *
     * @param {string} message - What failed
     * @param {unknown} error - What was thrown, if anything
     * @param {LogContext} context - The values of this record
     */
    public error(message: string, error?: unknown, context?: LogContext): void {
        this.#log('error', message, context, error);
    }

    /**
     * Wait until the records logged so far have left the sinks. Call it before exiting.
     */
    public async flush(): Promise<void> {
        await Promise.all(this.#state.sinks.map((sink) => sink.flush()));
    }

    #log(level: LogLevel, message: string, context?: LogContext, error?: unknown): void {
        if (LOG_LEVELS.indexOf(level) > LOG_LEVELS.indexOf(this.#state.level)) return;

        const record: LogRecord = {
            time: formatTimestamp(new Date()),
            level,
            source: this.#state.source,
            scope: this.#scope,
            message: this.#mask(message)
        };

        const entries = Object.entries(context ?? {})
            .filter((entry): entry is [string, string | number | boolean | null] => entry[1] !== undefined)
            .map(([key, value]) => [key, typeof value === 'string' ? this.#mask(value) : value]);

        if (entries.length > 0) {
            record.context = Object.fromEntries(entries);
        }

        if (error !== undefined && error !== null) {
            record.error = this.#maskError(serializeError(error));
        }

        for (const sink of this.#state.sinks) {
            sink.write(record);
        }
    }

    #maskError(error: LogError): LogError {
        const masked: LogError = { ...error, message: this.#mask(error.message) };

        if (error.stack) {
            masked.stack = this.#mask(error.stack);
        }

        return masked;
    }

    #mask(text: string): string {
        return this.#state.secrets.reduce((result, secret) => result.split(secret).join('***'), text);
    }
}
