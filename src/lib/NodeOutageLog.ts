import { serializeError } from './logger/serializeError.js';

import type { Logger } from './logger/Logger.js';


/** What lavashark reports after every connection that broke, whatever the cause was */
const CLOSE_NOTICE = 'WebSocket closed abnormally';

type Outage = {
    since: number;
    /** Why the last attempt failed */
    reason?: string;
    reminder: ReturnType<typeof setInterval>;
};

/**
 * Logs the outages of the Lavalink nodes without repeating every failed attempt:
 * the first failure, then a reminder while it lasts, then the reconnection.
 */
export class NodeOutageLog {
    public static readonly REMINDER_INTERVAL = 5 * 60_000;

    readonly #log: Logger;
    readonly #outages = new Map<string, Outage>();

    public constructor(logger: Logger) {
        this.#log = logger;
    }

    /** An error of a node that is not connected */
    public failed(node: string, error: unknown): void {
        const { message } = serializeError(error);
        const outage = this.#outages.get(node);

        if (outage) {
            if (!outage.reason || !message.startsWith(CLOSE_NOTICE)) outage.reason = message;
            this.#log.debug('Node is still failing', { node, reason: message });
            return;
        }

        this.#log.error('Node is unreachable', error, { node });
        this.#begin(node, message);
    }

    /** The connection was closed in order, no error follows */
    public disconnected(node: string): void {
        if (this.#outages.has(node)) return;

        this.#log.warn('Node disconnected', { node });
        this.#begin(node);
    }

    public connected(node: string): void {
        const outage = this.#outages.get(node);

        if (!outage) {
            this.#log.info('Node connected', { node });
            return;
        }

        clearInterval(outage.reminder);
        this.#outages.delete(node);
        this.#log.info('Node reconnected', { node, downSeconds: this.#secondsSince(outage.since) });
    }

    #begin(node: string, error?: string): void {
        const outage: Outage = {
            since: Date.now(),
            reason: error,
            reminder: setInterval(() => this.#remind(node, outage), NodeOutageLog.REMINDER_INTERVAL)
        };

        // A reminder must not keep the process alive
        outage.reminder.unref();
        this.#outages.set(node, outage);
    }

    #remind(node: string, outage: Outage): void {
        this.#log.error('Node is still unreachable', undefined, {
            node,
            downSeconds: this.#secondsSince(outage.since),
            reason: outage.reason
        });
    }

    #secondsSince(time: number): number {
        return Math.round((Date.now() - time) / 1_000);
    }
}
