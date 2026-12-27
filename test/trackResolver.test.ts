import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Track } from 'lavashark';

import { resolveStoredTracks } from '../src/utils/functions/trackResolver.js';


describe('resolveStoredTracks', () => {
    /** Resolve one saved entry with a length of ten minutes */
    const resolve = async (isStream: boolean) => {
        const track = new Track({
            encoded: 'e',
            info: {
                identifier: 'i', title: 't', author: 'a', length: isStream ? Number.MAX_SAFE_INTEGER : 200_000, position: 0,
                isSeekable: !isStream, isStream, uri: 'http://test/t', sourceName: 'http'
            }
        } as never);
        const lavashark = { decodeTracks: async () => [track] };

        const { resolved } = await resolveStoredTracks(lavashark as never, [{ encoded: 'e', durationMs: 600_000 }]);
        return (resolved[0].track as Track).duration.value;
    };

    it('keeps the saved length', async () => {
        assert.equal(await resolve(false), 600_000);
    });

    it('leaves a live stream without one', async () => {
        assert.equal(await resolve(true), 0);
    });
});
