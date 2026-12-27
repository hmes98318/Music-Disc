import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import Database from 'better-sqlite3';

import { DatabaseManager } from '../src/lib/DatabaseManager.js';


describe('the schema version of the database', () => {
    let dir: string;
    let path: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'database-'));
        path = join(dir, 'database.db');
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const manager = () => new DatabaseManager({
        config: { database: { path } },
        logger: { child: () => ({ info: () => {} }) }
    } as never);

    /** Look at the file without the manager */
    const inspect = <T>(read: (db: Database.Database) => T): T => {
        const db = new Database(path);
        try {
            return read(db);
        } finally {
            db.close();
        }
    };
    const version = () => inspect((db) => db.pragma('user_version', { simple: true }));
    const tables = () => inspect((db) => db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").pluck().all());

    it('is recorded in a new database', () => {
        const database = manager();
        database.initialize();
        database.close();

        assert.equal(version(), 1);
        assert.ok(tables().includes('playlists'));
    });

    it('lets the database be opened again with its data', () => {
        const first = manager();
        first.initialize();
        first.getDatabase()!.prepare('INSERT INTO guild_volumes (guild_id, volume) VALUES (?, ?)').run('guild', 30);
        first.close();

        const second = manager();
        second.initialize();
        assert.equal(second.getDatabase()!.prepare('SELECT volume FROM guild_volumes').pluck().get(), 30);
        second.close();
    });

    for (const [name, other] of [['without a version', 0], ['of a newer version', 2]] as const) {
        it(`refuses a database with tables ${name}, and leaves it as it was`, () => {
            inspect((db) => {
                db.exec('CREATE TABLE playlists (id INTEGER PRIMARY KEY)');
                db.pragma(`user_version = ${other}`);
            });

            const database = manager();
            assert.throws(() => database.initialize(), new RegExp(`schema version ${other}`));

            assert.equal(database.getDatabase(), null);
            assert.equal(version(), other);
            assert.deepEqual(tables(), ['playlists']);
        });
    }
});
