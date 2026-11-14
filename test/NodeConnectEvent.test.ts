import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { NodeConnectEvent } from '../src/events/lavashark/NodeConnectEvent.js';


describe('NodeConnectEvent', () => {
    it('forgets the session of the previous connection', () => {
        const outages = { connected: mock.fn() };
        let sessionId = 'previous';
        const node = { identifier: 'Node 1', rest: { set setSessionId(id: string) { sessionId = id; } } };

        new NodeConnectEvent(outages as never).execute({} as never, {} as never, node as never);

        assert.equal(sessionId, '');
        assert.equal(outages.connected.mock.callCount(), 1);
    });
});
