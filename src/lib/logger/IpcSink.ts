import type { LogRecord, LogRecordIPCMessage, LogSink } from '../../@types/index.js';


/**
 * Sends the records of a shard to the controller, which prints and writes them.
 * Without a channel to the controller they go to the fallback, so they are not lost.
 */
export class IpcSink implements LogSink {
    readonly #fallback: LogSink;
    /** Settles once the latest record has left the process */
    #lastSend: Promise<void>;

    public constructor(fallback: LogSink) {
        this.#fallback = fallback;
        this.#lastSend = Promise.resolve();
    }

    public write(record: LogRecord): void {
        const send = process.send?.bind(process);

        if (!send || !process.connected) {
            this.#fallback.write(record);
            return;
        }

        const message: LogRecordIPCMessage = { type: 'LOG_RECORD', record };

        this.#lastSend = new Promise((resolve) => {
            send(message, undefined, undefined, (error: Error | null) => {
                if (error) this.#fallback.write(record);
                resolve();
            });
        });
    }

    public flush(): Promise<void> {
        return this.#lastSend;
    }
}
