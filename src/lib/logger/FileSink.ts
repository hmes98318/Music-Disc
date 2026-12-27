import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, appendFileSync } from 'node:fs';
import { appendFile, readdir, rename, unlink } from 'node:fs/promises';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

import { formatTimestamp } from './formatTimestamp.js';
import { isLogRecord } from './isLogRecord.js';

import type { LogRecord, LogSink } from '../../@types/index.js';


/** `bot-2026-12-22.jsonl`, its archive `bot-2026-12-22.jsonl.gz` and further ones `bot-2026-12-22.1.jsonl.gz` */
const FILE_NAME = /^bot-(\d{4}-\d{2}-\d{2})(?:\.\d+)?\.jsonl(\.gz)?$/;
const DAY = 24 * 60 * 60 * 1000;


/**
 * Writes records to one JSON Lines file per day. Only the controller has one.
 * A file is named after the day it is written on, and that day never goes back, so a record
 * that arrives late does not reopen an archived file.
 */
export class FileSink implements LogSink {
    public retentionDays: number;

    readonly #directory: string;
    readonly #now: () => Date;

    #date: string;
    #queue: string[];
    #writing: boolean;
    #drained: Array<() => void>;
    #maintenance: Promise<void>;

    /**
     * @param {string} directory - Directory of the log files, created when missing
     * @param {number} retentionDays - Files older than this many days are deleted
     * @param {Function} now - The current time
     */
    public constructor(directory: string, retentionDays: number = 30, now: () => Date = () => new Date()) {
        this.#directory = directory;
        this.retentionDays = retentionDays;
        this.#now = now;
        this.#date = this.#today();
        this.#queue = [];
        this.#writing = false;
        this.#drained = [];
        this.#maintenance = Promise.resolve();

        mkdirSync(directory, { recursive: true });
        this.#closeLastLine();
    }

    public write(record: LogRecord): void {
        this.#queue.push(JSON.stringify(record) + '\n');
        void this.#drain();
    }

    public flush(): Promise<void> {
        if (!this.#writing && this.#queue.length === 0) {
            return Promise.resolve();
        }

        return new Promise((resolve) => this.#drained.push(resolve));
    }

    /**
     * Read the records of the current file. Lines that are not a record are skipped.
     */
    public readCurrent(): LogRecord[] {
        const file = this.#file();
        if (!existsSync(file)) return [];

        const records: LogRecord[] = [];

        for (const line of readFileSync(file, 'utf-8').split('\n')) {
            if (!line) continue;

            try {
                const record: unknown = JSON.parse(line);
                if (isLogRecord(record)) records.push(record);
            } catch {
                // A line that was cut off when the process was killed
            }
        }

        return records;
    }

    /**
     * Compress the files of earlier days and delete the expired ones. Runs one at a time.
     */
    public maintain(): Promise<void> {
        this.#maintenance = this.#maintenance
            .then(() => this.#cleanUp())
            .catch((error) => void process.stderr.write(`Failed to maintain the log files: ${error}\n`));

        return this.#maintenance;
    }

    async #drain(): Promise<void> {
        if (this.#writing) return;
        this.#writing = true;

        while (this.#queue.length > 0) {
            const today = this.#today();

            if (today > this.#date) {
                this.#date = today;
                void this.maintain();
            }

            try {
                await appendFile(this.#file(), this.#queue.splice(0).join(''), 'utf-8');
            } catch (error) {
                process.stderr.write(`Failed to write the log file: ${error}\n`);
            }
        }

        this.#writing = false;

        for (const resolve of this.#drained.splice(0)) {
            resolve();
        }
    }

    async #cleanUp(): Promise<void> {
        const current = Date.parse(this.#date);

        for (const name of await readdir(this.#directory)) {
            const match = FILE_NAME.exec(name);
            if (!match) continue;

            const [, date, compressed] = match;
            const file = path.join(this.#directory, name);

            if ((current - Date.parse(date)) / DAY > this.retentionDays) {
                await unlink(file);
            }
            else if (!compressed && date < this.#date) {
                await this.#compress(file, date);
            }
        }
    }

    async #compress(file: string, date: string): Promise<void> {
        let target = path.join(this.#directory, `bot-${date}.jsonl.gz`);

        // Never replace an archive
        for (let index = 1; existsSync(target); index++) {
            target = path.join(this.#directory, `bot-${date}.${index}.jsonl.gz`);
        }

        // The original stays until the archive is complete
        await pipeline(createReadStream(file), createGzip(), createWriteStream(`${target}.tmp`));
        await rename(`${target}.tmp`, target);
        await unlink(file);
    }

    /** A killed process can leave half a line, which the next record must not be appended to */
    #closeLastLine(): void {
        const file = this.#file();
        if (!existsSync(file)) return;

        const content = readFileSync(file, 'utf-8');
        if (content && !content.endsWith('\n')) {
            appendFileSync(file, '\n');
        }
    }

    #file(): string {
        return path.join(this.#directory, `bot-${this.#date}.jsonl`);
    }

    #today(): string {
        return formatTimestamp(this.#now()).slice(0, 10);
    }
}
