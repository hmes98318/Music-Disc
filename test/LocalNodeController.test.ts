import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { LocalNodeController } from '../src/lib/localnode/LocalNodeController.js';
import { Logger } from '../src/lib/logger/Logger.js';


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


describe('LocalNodeController.initialize', () => {
    it('refuses to start without lavalink/application.yml', async () => {
        const directory = await mkdtemp(path.join(os.tmpdir(), 'local-node-'));
        const previous = process.cwd();
        process.chdir(directory);

        try {
            const controller = new LocalNodeController('http://127.0.0.1:1/Lavalink.jar', new Logger(0, [], 'Test'));
            await assert.rejects(controller.initialize(), /lavalink\/application\.yml is missing/);
            assert.equal(controller.isProcessActive(), false);
        }
        finally {
            process.chdir(previous);
            await rm(directory, { recursive: true });
        }
    });
});
