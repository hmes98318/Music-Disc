import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { FileSink } from '../../src/lib/logger/FileSink.js';
import { IpcSink } from '../../src/lib/logger/IpcSink.js';
import { Logger } from '../../src/lib/logger/Logger.js';
import { ShardLogReceiver } from '../../src/lib/logger/ShardLogReceiver.js';
import { MemorySink } from '../fixtures/MemorySink.js';

import type { ShardingManager } from 'discord.js';


const fixture = fileURLToPath(new URL('../fixtures/logShard.ts', import.meta.url));

describe('logs of the shards', () => {
    it('arrive complete and in order from several shards at once, also after a restart', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'log-'));
        const file = new FileSink(directory);
        const manager = new EventEmitter();
        new ShardLogReceiver([file]).attach(manager as unknown as ShardingManager);

        // As discord.js does, the shard object stays while its processes come and go
        const shards = [0, 1, 2, 3].map((id) => Object.assign(new EventEmitter(), { id }));
        shards.forEach((shard) => manager.emit('shardCreate', shard));

        const run = async (shard: typeof shards[number], start: number) => {
            const child = fork(fixture, [String(shard.id), '100', String(start)], {
                execArgv: ['--import', 'tsx'],
                stdio: ['ignore', 'pipe', 'inherit', 'ipc']
            });
            child.on('message', (message) => shard.emit('message', message));
            await once(child, 'close');
        };

        const start = Date.now() + 1_500;
        await Promise.all(shards.map((shard) => run(shard, start)));
        await run(shards[0], 0);
        await file.flush();

        const records = file.readCurrent();
        rmSync(directory, { recursive: true, force: true });

        assert.equal(records.length, 500);
        for (const shard of shards) {
            const own = records.filter((record) => record.source === shard.id).map((record) => record.message);
            const expected = Array.from({ length: 100 }, (_, index) => `record ${index}`);
            assert.deepEqual(own, shard.id === 0 ? [...expected, ...expected] : expected);
        }
    });

    it('go to the fallback without a channel to the controller', async () => {
        const fallback = new MemorySink();
        const logger = new Logger(0, [new IpcSink(fallback)]);
        const send = process.send;
        process.send = undefined;

        try {
            logger.info('kept');
            await logger.flush();
        } finally {
            process.send = send;
        }

        assert.deepEqual(fallback.records.map((record) => record.message), ['kept']);
    });
});
