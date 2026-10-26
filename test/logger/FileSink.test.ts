import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { gunzipSync } from 'node:zlib';

import { FileSink } from '../../src/lib/logger/FileSink.js';
import { Logger } from '../../src/lib/logger/Logger.js';


describe('FileSink', () => {
    let directory: string;
    let now: Date;

    const files = () => readdirSync(directory).sort();
    const messages = (name: string) => {
        const content = readFileSync(path.join(directory, name));
        return (name.endsWith('.gz') ? gunzipSync(content) : content).toString().trim().split('\n').map((line) => JSON.parse(line).message);
    };
    const open = (retentionDays = 30) => {
        const sink = new FileSink(directory, retentionDays, () => now);
        return { sink, logger: new Logger('main', [sink]) };
    };
    const midnight = async (sink: FileSink, logger: Logger, day: number, message: string) => {
        now = new Date(2026, 11, day, 12);
        logger.info(message);
        await sink.flush();
        await sink.maintain();
    };

    beforeEach(() => {
        directory = mkdtempSync(path.join(tmpdir(), 'log-'));
        now = new Date(2026, 11, 22, 12);
    });
    afterEach(() => rmSync(directory, { recursive: true, force: true }));

    it('writes one line per record into the file of the day', async () => {
        const { sink, logger } = open();
        logger.error('Failed', new Error('first\nsecond'), { query: '[2000-01-01]\nnext' });
        logger.info('next');
        await sink.flush();

        assert.deepEqual(files(), ['bot-2026-12-22.jsonl']);
        assert.deepEqual(messages('bot-2026-12-22.jsonl'), ['Failed', 'next']);
    });

    it('does not take a date from what is logged', async () => {
        const { sink, logger } = open();
        logger.info('morning');
        logger.info('[2000-01-01] command');
        logger.info('afternoon');
        await sink.flush();

        assert.deepEqual(files(), ['bot-2026-12-22.jsonl']);
    });

    it('compresses the earlier days and never replaces an archive', async () => {
        const { sink, logger } = open();
        writeFileSync(path.join(directory, 'bot-2026-12-22.jsonl.gz'), 'kept');
        logger.info('old day');
        await sink.flush();

        await midnight(sink, logger, 23, 'new day');

        assert.deepEqual(files(), ['bot-2026-12-22.1.jsonl.gz', 'bot-2026-12-22.jsonl.gz', 'bot-2026-12-23.jsonl']);
        assert.deepEqual(messages('bot-2026-12-22.1.jsonl.gz'), ['old day']);
        assert.equal(readFileSync(path.join(directory, 'bot-2026-12-22.jsonl.gz'), 'utf-8'), 'kept');
    });

    it('does not go back to an earlier day', async () => {
        const { sink, logger } = open();
        await midnight(sink, logger, 23, 'first');
        await midnight(sink, logger, 22, 'late');

        assert.deepEqual(messages('bot-2026-12-23.jsonl'), ['first', 'late']);
    });

    it('deletes the files older than the retention', async () => {
        for (const name of ['bot-2026-12-19.jsonl.gz', 'bot-2026-12-20.jsonl.gz', 'bot.log', 'other.txt']) {
            writeFileSync(path.join(directory, name), 'x');
        }

        await open(2).sink.maintain();

        assert.deepEqual(files(), ['bot-2026-12-20.jsonl.gz', 'bot.log', 'other.txt']);
    });

    it('reads the current file back, also after a line was cut off', async () => {
        const first = open();
        first.logger.info('before');
        await first.sink.flush();
        appendFileSync(path.join(directory, 'bot-2026-12-22.jsonl'), '{"time":"cut');

        const second = open();
        second.logger.info('after');
        await second.sink.flush();

        assert.deepEqual(second.sink.readCurrent().map((record) => record.message), ['before', 'after']);
    });

    it('is used also when the process has an IPC channel', async () => {
        const send = process.send;
        process.send = () => true;

        try {
            const { sink, logger } = open();
            logger.info('written');
            await sink.flush();

            assert.deepEqual(messages('bot-2026-12-22.jsonl'), ['written']);
        } finally {
            process.send = send;
        }
    });
});
