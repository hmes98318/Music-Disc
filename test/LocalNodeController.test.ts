import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LocalNodeController } from '../src/lib/localnode/LocalNodeController.js';


describe('LocalNodeController.releaseOf', () => {
    const releases = 'https://github.com/lavalink-devs/Lavalink/releases';

    it('reads the release a download link names', () => {
        assert.equal(LocalNodeController.releaseOf(`${releases}/download/4.2.2/Lavalink.jar`), '4.2.2');
        assert.equal(LocalNodeController.releaseOf(`${releases}/download/4.0.0-beta.5/Lavalink.jar`), '4.0.0-beta.5');
    });

    it('returns null for a link that does not name one', () => {
        assert.equal(LocalNodeController.releaseOf(`${releases}/latest/download/Lavalink.jar`), null);
        assert.equal(LocalNodeController.releaseOf('http://127.0.0.1:33555/Lavalink.jar'), null);
    });
});
