import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import express from 'express';
import undici from 'undici';

import { AuthRouter } from '../src/lib/api/routes/AuthRouter.js';
import { LoginTypeEnum } from '../src/@types/index.js';

import type { AddressInfo } from 'node:net';


/** Run the OAuth2 login of an admin, with Discord answering the two requests with these bodies */
const logIn = async (answers: unknown[]) => {
    const request = mock.method(undici, 'request', async () => {
        const body = answers[request.mock.callCount()];
        return { statusCode: 200, body: { json: async () => body } };
    });
    const createSession = mock.fn();
    const quiet = { info: () => {}, warn: () => {}, error: () => {} };
    const deps = {
        bot: {
            config: {
                bot: { admin: ['admin'], clientSecret: 'secret' },
                webDashboard: { loginType: LoginTypeEnum.OAUTH2, oauth2: { link: 'https://discord.test/authorize?x=1', redirectUri: 'http://test' } }
            },
            logger: { child: () => quiet }
        },
        shardSupervisor: { botUserId: 'bot' },
        sessionManager: {
            checkBlocked: () => false, verifyAndRefreshSession: () => false,
            unblockIP: () => {}, blockIP: () => {}, createSession
        }
    };

    const app = express().use(new AuthRouter(deps as never).getRouter());
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
        const link = await fetch(`${base}/oauth2/authorization-url`, { method: 'POST' });
        const cookie = link.headers.get('set-cookie')?.split(';')[0] ?? '';
        const state = cookie.split('=')[1];
        const callback = await fetch(`${base}/oauth2/callback?code=c&state=${state}`, { headers: { cookie }, redirect: 'manual' });

        return { location: callback.headers.get('location'), sessions: createSession.mock.callCount() };
    }
    finally {
        server.close();
    }
};

describe('the OAuth2 login of the dashboard', () => {
    afterEach(() => mock.restoreAll());

    const token = { token_type: 'Bearer', access_token: 'token' };

    it('opens a session for an admin', async () => {
        assert.deepEqual(await logIn([token, { id: 'admin' }]), { location: '/', sessions: 1 });
    });

    for (const [name, answers] of [
        ['the token', [{ error: 'invalid_grant' }]],
        ['the user id', [token, { message: 'nope' }]]
    ] as const) {
        it(`opens none when Discord answers without ${name}`, async () => {
            const result = await logIn([...answers]);

            assert.equal(result.sessions, 0);
            assert.match(result.location ?? '', /callback_failed/);
        });
    }
});
