import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { NodeDisconnectEvent } from '../src/events/lavashark/NodeDisconnectEvent.js';


describe('NodeDisconnectEvent', () => {
    const disconnect = (stillListed: boolean) => {
        const outages = { disconnected: mock.fn() };
        const node = { identifier: 'Node 1' };
        const client = { lavashark: { nodes: stillListed ? [node] : [] } };

        new NodeDisconnectEvent(outages as never).execute({} as never, client as never, node as never);

        return outages.disconnected.mock.callCount();
    };

    it('reports a node that lost its connection', () => {
        assert.equal(disconnect(true), 1);
    });

    it('says nothing about a node the bot removed', () => {
        assert.equal(disconnect(false), 0);
    });
});
