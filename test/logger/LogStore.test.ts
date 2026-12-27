import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Logger } from '../../src/lib/logger/Logger.js';
import { LogStore } from '../../src/lib/logger/LogStore.js';


describe('LogStore', () => {
    const fill = (store: LogStore, count: number) => {
        const logger = new Logger(0, [store]);
        for (let index = 1; index <= count; index++) logger.info(`m${index}`);
    };
    const messages = (store: LogStore, query: Parameters<LogStore['query']>[0]) => store.query(query).items.map((item) => item.message);

    it('pages from the newest, forwards and backwards', () => {
        const store = new LogStore();
        fill(store, 6);

        const latest = store.query({ limit: 2 });
        assert.deepEqual(latest.items.map((item) => item.cursor), [6, 5]);
        assert.deepEqual([latest.pagination.hasOlder, latest.pagination.hasNewer], [true, false]);

        assert.deepEqual(messages(store, { limit: 2, before: 5 }), ['m4', 'm3']);
        assert.deepEqual(messages(store, { limit: 10, after: 4 }), ['m6', 'm5']);
        assert.equal(store.query({ limit: 10, after: 4 }).pagination.hasOlder, false);
        assert.equal(store.query({ limit: 1, after: 4 }).pagination.hasOlder, true);
    });

    it('drops the oldest records and keeps the cursors growing', () => {
        const store = new LogStore(3);
        fill(store, 5);

        assert.deepEqual(store.query({ limit: 10 }).items.map((item) => item.cursor), [5, 4, 3]);
    });

    it('starts with the records of before', () => {
        const before = new LogStore();
        fill(before, 2);
        const store = new LogStore(10, before.query({ limit: 10 }).items.reverse());
        fill(store, 1);

        assert.deepEqual(store.query({ limit: 10 }).items.map((item) => item.cursor), [3, 2, 1]);
    });

    it('filters by level, process, module and text', () => {
        const store = new LogStore();
        const logger = new Logger('main', [store]);
        const shard = new Logger(1, [store]);

        logger.child('Api').info('Listening', { port: 33333 });
        shard.child('Playlist').warn('Slow');
        shard.child('Database').error('Failed', new Error('database is locked'));

        assert.deepEqual(messages(store, { limit: 10, level: 'warn' }), ['Failed', 'Slow']);
        assert.deepEqual(messages(store, { limit: 10, source: 'main' }), ['Listening']);
        assert.deepEqual(messages(store, { limit: 10, scope: 'Playlist' }), ['Slow']);
        assert.deepEqual(messages(store, { limit: 10, search: 'LOCKED' }), ['Failed']);
        assert.deepEqual(messages(store, { limit: 10, search: 'port=333' }), ['Listening']);
        assert.deepEqual(store.facets, { scopes: ['Api', 'Database', 'Playlist'], sources: ['main', 1] });
    });
});
