import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ConsoleSink } from '../../src/lib/logger/ConsoleSink.js';
import { formatTimestamp } from '../../src/lib/logger/formatTimestamp.js';
import { Logger } from '../../src/lib/logger/Logger.js';
import { serializeError } from '../../src/lib/logger/serializeError.js';
import { MemorySink } from '../fixtures/MemorySink.js';


describe('formatTimestamp', () => {
    it('writes ISO 8601 with milliseconds and the offset', () => {
        const date = new Date(2026, 11, 22, 9, 5, 3, 7);
        const text = formatTimestamp(date);

        assert.match(text, /^2026-12-22T09:05:03\.007[+-]\d{2}:\d{2}$/);
        assert.equal(new Date(text).getTime(), date.getTime());
    });
});

describe('serializeError', () => {
    it('keeps the stack, the code and the cause', () => {
        const error = Object.assign(new Error('outer', { cause: new TypeError('inner') }), { code: 'E_OUTER' });
        const result = serializeError(error);

        assert.equal(result.code, 'E_OUTER');
        assert.match(result.stack ?? '', /Error: outer\n\s+at /);
        assert.match(result.stack ?? '', /Caused by: TypeError: inner/);
    });

    it('takes the message of an AggregateError from its errors', () => {
        const result = serializeError(new AggregateError([new Error('refused on ::1'), new Error('refused on 127.0.0.1')]));

        assert.equal(result.message, 'refused on ::1; refused on 127.0.0.1');
        assert.match(result.stack ?? '', /^AggregateError: refused on ::1; refused on 127\.0\.0\.1\n/);
    });

    it('describes a value that is not an error', () => {
        assert.deepEqual(serializeError({ status: 500 }), { name: 'NonError', message: '{"status":500}' });
        assert.deepEqual(serializeError('nope'), { name: 'NonError', message: 'nope' });
    });
});

describe('Logger', () => {
    it('logs from its level up, which the children share', () => {
        const sink = new MemorySink();
        const logger = new Logger('main', [sink]);
        const child = logger.child('Playlist');

        child.debug('hidden');
        logger.setLevel('debug');
        child.debug('shown');
        logger.setLevel('error');
        child.warn('hidden too');

        assert.deepEqual(sink.records.map((record) => [record.scope, record.message]), [['Playlist', 'shown']]);
    });

    it('builds a record with the context and the error', () => {
        const sink = new MemorySink();
        new Logger(3, [sink], 'Playlist').error('Failed', new Error('locked'), { guildId: '1', name: undefined, count: 0 });

        const [record] = sink.records;
        assert.equal(record.source, 3);
        assert.equal(record.level, 'error');
        assert.deepEqual(record.context, { guildId: '1', count: 0 });
        assert.equal(record.error?.message, 'locked');
    });

    it('masks the secrets everywhere, also the ones a child logs', () => {
        const sink = new MemorySink();
        const logger = new Logger('main', [sink]);
        logger.addSecrets(['super-secret-token', 'short', null]);
        logger.child('Api').error('Token super-secret-token', new Error('bad super-secret-token'), { header: 'Bot super-secret-token' });

        assert.doesNotMatch(JSON.stringify(sink.records), /super-secret-token/);
        logger.info('short');
        assert.equal(sink.records[1].message, 'short');
    });
});

describe('ConsoleSink', () => {
    const sink = new ConsoleSink(false, () => {});

    it('aligns the columns and quotes values with spaces', () => {
        const text = sink.format({
            time: '2026-12-22T19:16:21.456+08:00',
            level: 'info',
            source: 0,
            scope: 'Command',
            message: '/play',
            context: { guild: 'My Server', user: 'alice' }
        });

        assert.equal(text, '2026-12-22T19:16:21.456+08:00  INFO   #0    Command     /play  guild="My Server" user=alice');
    });

    it('cannot be tricked into another line or a colour', () => {
        const text = sink.format({
            time: 't',
            level: 'info',
            source: 'main',
            scope: 'Command',
            message: 'a\n2026-01-01 forged',
            context: { name: '\x1b[31mred\r\nnext' }
        });

        assert.equal(text.split('\n').length, 1);
        assert.doesNotMatch(text, /\p{Cc}/u);
    });

    it('indents the stack and shows the code', () => {
        const text = sink.format({
            time: 't',
            level: 'error',
            source: 1,
            scope: 'Database',
            message: 'Failed',
            error: { name: 'SqliteError', message: 'locked', code: 'SQLITE_BUSY', stack: 'SqliteError: locked\n    at run' }
        });

        assert.deepEqual(text.split('\n').slice(1), ['    SqliteError: locked (SQLITE_BUSY)', '        at run']);
    });
});
