import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { DashboardManager } from '../src/lib/DashboardManager.js';


describe('DashboardManager with a stopped player', () => {
    it('sends nothing', async () => {
        const send = mock.fn(async () => ({}));
        const channel = { isSendable: () => true, send };
        const error = mock.fn();
        const bot = { logger: { child: () => ({ error }) } };
        const client = { shutdown: { isActive: false }, lavashark: { getPlayer: () => null }, channels: { cache: new Map([['text', channel]]) } };
        const dashboard = new DashboardManager(bot as never, client as never);
        const player = { guildId: 'guild', textChannelId: 'text', dashboardMsg: null, current: null };

        await dashboard.initialize(channel as never, player as never);
        await dashboard.update(player as never, null as never);

        assert.equal(send.mock.callCount(), 0);
        assert.equal(error.mock.callCount(), 0);
    });
});
