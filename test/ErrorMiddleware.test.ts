import assert from 'node:assert/strict';
import { once } from 'node:events';
import { describe, it, mock } from 'node:test';

import express from 'express';

import { ErrorMiddleware } from '../src/lib/api/middleware/ErrorMiddleware.js';

import type { AddressInfo } from 'node:net';


/** Send one request to an app that has the error handler behind it */
async function request(body: string) {
    const log = { error: mock.fn() };
    const app = express();
    app.use(express.json());
    app.post('/', () => { throw new Error('secret detail'); });
    app.use(new ErrorMiddleware(log as never).handle());

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    try {
        const { port } = server.address() as AddressInfo;
        const response = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
        return { status: response.status, text: await response.text(), log };
    } finally {
        server.close();
    }
}

describe('ErrorMiddleware', () => {
    it('answers a body that is not JSON without a stack trace', async () => {
        const { status, text, log } = await request('{oops');

        assert.equal(status, 400);
        assert.equal(JSON.parse(text).code, 'INVALID_REQUEST');
        assert.ok(!text.includes('at '));
        assert.equal(log.error.mock.callCount(), 0);
    });

    it('logs a failed handler and keeps its reason out of the answer', async () => {
        const { status, text, log } = await request('{}');

        assert.equal(status, 500);
        assert.equal(JSON.parse(text).code, 'INTERNAL_ERROR');
        assert.ok(!text.includes('secret detail'));
        assert.equal(log.error.mock.callCount(), 1);
    });
});
