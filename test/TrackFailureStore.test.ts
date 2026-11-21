import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isShardTrackFailureMessage } from '../src/lib/shard/ShardMessages.js';
import { TrackFailureStore } from '../src/lib/shard/TrackFailureStore.js';

import type { TrackFailure } from '../src/@types/index.js';


const failure = (title: string, aborted = false): TrackFailure => ({
    at: new Date(0).toISOString(), guildId: 'guild', guildName: 'Guild', title, uri: 'u', source: 'youtube',
    kind: 'exception', severity: null, message: 'm', aborted
});

describe('TrackFailureStore', () => {
    it('keeps the latest failures, newest first, and counts all of them', () => {
        const store = new TrackFailureStore();
        for (let i = 0; i <= TrackFailureStore.LIMIT; i++) store.add(1, failure(`t${i}`, i === 0));

        const { total, aborted, items } = store.summary;
        assert.equal(total, TrackFailureStore.LIMIT + 1);
        assert.equal(aborted, 1);
        assert.equal(items.length, TrackFailureStore.LIMIT);
        assert.equal(items[0].title, `t${TrackFailureStore.LIMIT}`);
        assert.equal(items[0].shardId, 1);
        assert.equal(items.at(-1)?.title, 't1');
    });
});

describe('isShardTrackFailureMessage', () => {
    it('accepts a complete failure only', () => {
        assert.equal(isShardTrackFailureMessage({ type: 'SHARD_TRACK_FAILURE', failure: failure('t') }), true);
        assert.equal(isShardTrackFailureMessage({ type: 'SHARD_TRACK_FAILURE', failure: { title: 't' } }), false);
        assert.equal(isShardTrackFailureMessage({ type: 'SHARD_STATS' }), false);
    });
});
