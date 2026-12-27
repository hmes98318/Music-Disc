import type { LogRecord, LogSink } from '../../src/@types/index.js';


export class MemorySink implements LogSink {
    public readonly records: LogRecord[] = [];

    public write(record: LogRecord): void {
        this.records.push(record);
    }

    public flush(): Promise<void> {
        return Promise.resolve();
    }
}
