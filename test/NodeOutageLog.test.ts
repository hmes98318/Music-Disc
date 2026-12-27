import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { Logger } from '../src/lib/logger/Logger.js';
import { NodeOutageLog } from '../src/lib/NodeOutageLog.js';
import { MemorySink } from './fixtures/MemorySink.js';


describe('NodeOutageLog', () => {
    let sink: MemorySink;
    let logger: Logger;
    let outages: NodeOutageLog;

    const lines = () => sink.records.map((record) => `${record.level} ${record.message}`);
    const wait = (ms: number) => mock.timers.tick(ms);

    beforeEach(() => {
        mock.timers.enable({ apis: ['setInterval', 'Date'] });
        sink = new MemorySink();
        logger = new Logger(0, [sink], 'Lavalink');
        outages = new NodeOutageLog(logger);
    });

    afterEach(() => mock.timers.reset());

    it('logs the first failure and not the retries that follow', () => {
        outages.failed('Node 1', new Error('refused'));

        for (let attempt = 0; attempt < 10; attempt++) {
            wait(5_000);
            outages.failed('Node 1', new Error('closed with 1006'));
        }

        assert.deepEqual(lines(), ['error Node is unreachable']);
        assert.match(sink.records[0].error?.stack ?? '', /Error: refused/);
    });

    it('reminds while the node stays unreachable, even without further errors', () => {
        outages.failed('Node 1', new Error('WebSocket closed abnormally with code 1006.'));
        outages.failed('Node 1', new Error('refused'));
        outages.failed('Node 1', new Error('WebSocket closed abnormally with code 1006.'));
        wait(NodeOutageLog.REMINDER_INTERVAL);
        wait(NodeOutageLog.REMINDER_INTERVAL);

        assert.deepEqual(lines(), ['error Node is unreachable', 'error Node is still unreachable', 'error Node is still unreachable']);
        assert.deepEqual(sink.records[2].context, { node: 'Node 1', downSeconds: 600, reason: 'refused' });
    });

    it('logs the reconnection with the length of the outage and stops reminding', () => {
        outages.failed('Node 1', new Error('refused'));
        wait(42_000);
        outages.connected('Node 1');
        wait(NodeOutageLog.REMINDER_INTERVAL);

        assert.deepEqual(lines(), ['error Node is unreachable', 'info Node reconnected']);
        assert.deepEqual(sink.records[1].context, { node: 'Node 1', downSeconds: 42 });
    });

    it('treats an orderly disconnect as the start of an outage', () => {
        outages.connected('Node 1');
        outages.disconnected('Node 1');
        outages.failed('Node 1', new Error('refused'));
        wait(NodeOutageLog.REMINDER_INTERVAL);
        outages.connected('Node 1');

        assert.deepEqual(lines(), ['info Node connected', 'warn Node disconnected', 'error Node is still unreachable', 'info Node reconnected']);
        assert.equal(sink.records[2].context?.reason, 'refused');
    });

    it('keeps the nodes apart', () => {
        outages.failed('Node 1', new Error('refused'));
        outages.failed('Node 2', new Error('refused'));
        outages.connected('Node 2');
        wait(NodeOutageLog.REMINDER_INTERVAL);

        assert.deepEqual(sink.records.map((record) => record.context?.node), ['Node 1', 'Node 2', 'Node 2', 'Node 1']);
    });

    it('keeps every attempt at the debug level', () => {
        logger.setLevel('debug');
        outages.failed('Node 1', new Error('refused'));
        outages.failed('Node 1', new Error('closed with 1006'));

        assert.deepEqual(lines(), ['error Node is unreachable', 'debug Node is still failing']);
    });
});
