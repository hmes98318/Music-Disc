import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { QueueLimitManager } from '../src/lib/QueueLimitManager.js';


/** A queue with songs of one user, the first of them playing */
const playerWith = (songs: number, requesterId: string = 'u') => ({
    current: songs > 0 ? { requester: { id: requesterId } } : null,
    queue: { tracks: Array.from({ length: Math.max(0, songs - 1) }, () => ({ requester: { id: requesterId } })) }
}) as never;

const botWith = (admin: string[] = []) => ({
    config: { bot: { admin, dj: [], djMode: 'DYNAMIC', maxQueuedSongs: { enabled: true, global: 10, default: 5, djs: 8, roles: {} } } }
}) as never;

/** The translation key and its values, as the command would be told */
const context = { t: (key: string, options: object) => JSON.stringify({ key, ...options }) } as never;

describe('QueueLimitManager', () => {
    it('reports the limit of the user when that one is reached', () => {
        const check = QueueLimitManager.canAddSongs(botWith(), playerWith(5), 'u', null);

        assert.equal(check.canAdd, false);
        assert.deepEqual(JSON.parse(QueueLimitManager.reachedMessage(context, check)), {
            key: 'commands:ERROR_QUEUE_LIMIT_REACHED', current: 5, limit: 5
        });
    });

    it('reports the queue limit to a user without a limit of their own', () => {
        const check = QueueLimitManager.canAddSongs(botWith(['u']), playerWith(10), 'u', null);

        assert.equal(check.canAdd, false);
        assert.deepEqual(JSON.parse(QueueLimitManager.reachedMessage(context, check)), {
            key: 'commands:ERROR_QUEUE_FULL', current: 10, limit: 10
        });
    });

    it('counts a partly added playlist against the limit that cuts it', () => {
        const addition = QueueLimitManager.calculatePlaylistAddition(botWith(['u']), playerWith(4, 'other'), 'u', null, 20);

        assert.deepEqual(JSON.parse(QueueLimitManager.partialMessage(context, addition)), {
            key: 'commands:MESSAGE_PLAYLIST_PARTIAL_QUEUE_FULL', added: 6, skipped: 14, current: 10, limit: 10
        });
    });

    it('adds a whole playlist when nothing limits it', () => {
        const bot = { config: { bot: { admin: [], maxQueuedSongs: { enabled: false } } } } as never;
        const addition = QueueLimitManager.calculatePlaylistAddition(bot, playerWith(0), 'u', null, 200);

        assert.equal(addition.canAddCount, 200);
        assert.equal(addition.willSkipCount, 0);
    });
});
