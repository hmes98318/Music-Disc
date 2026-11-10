import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { LavaShark } from 'lavashark';

import { PlayerSession } from '../src/lib/PlayerSession.js';


describe('PlayerSession.connect', () => {
    it('gives a new player its node before connecting', async () => {
        const lavashark = new LavaShark({
            nodes: [{ id: 'Node 1', hostname: 'localhost', port: 2333, password: '' }],
            disabledSources: ['SPOTIFY', 'APPLE_MUSIC', 'DEEZER'],
            sendWS: () => {}
        });
        const node = { identifier: 'Node 1' };
        // As when the last lookup is old: the node is pinged first
        lavashark.bestNode = async () => {
            await sleep(10);
            return node as never;
        };
        const player = lavashark.createPlayer({ guildId: '1', voiceChannelId: '2' });
        assert.equal(player.node, undefined);

        await PlayerSession.connect({ lavashark } as never, player);

        assert.equal(player.node, node);
    });
});
