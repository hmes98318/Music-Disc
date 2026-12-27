import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import Database from 'better-sqlite3';

import { DatabaseManager } from '../src/lib/DatabaseManager.js';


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


describe('the schema version of the database', () => {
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

            assert.throws(() => database.getDatabase(), /not open/);
            assert.equal(version(), other);
            assert.deepEqual(tables(), ['playlists']);
        });
    }
});

describe('a database that is not open', () => {
    it('refuses to be read or written', () => {
        const database = manager();
        database.initialize();
        database.close();

        assert.throws(() => database.getDatabase(), /not open/);
        assert.throws(() => database.executeTransaction(() => {}), /not open/);
    });
});

describe('deleting the data of a guild', () => {
    interface Column {
        name: string;
        type: string;
        pk: number;
    }

    /** Every table with a `guild_id` column, parents first, so that a new table is covered too */
    const guildTables = (db: Database.Database) => db.prepare(`
        SELECT t.name FROM sqlite_schema AS t
        WHERE t.type = 'table' AND EXISTS (SELECT 1 FROM pragma_table_info(t.name) WHERE name = 'guild_id')
        ORDER BY t.rowid
    `).pluck().all() as string[];

    /** Add a row for the guild, with a made up value for every other column */
    const insert = (db: Database.Database, table: string, guildId: string) => {
        const columns = (db.prepare('SELECT name, type, pk FROM pragma_table_info(?)').all(table) as Column[])
            // An integer primary key is assigned by SQLite
            .filter((column) => !(column.pk && column.type === 'INTEGER'));
        const values = columns.map((column) => {
            if (column.name === 'guild_id') return guildId;
            return column.type === 'INTEGER' ? 1 : `${column.name}-${guildId}`;
        });

        db.prepare(`INSERT INTO ${table} (${columns.map((column) => column.name)}) VALUES (${columns.map(() => '?')})`)
            .run(...values);
    };

    it('removes it from every table and leaves the other guilds', () => {
        const database = manager();
        database.initialize();
        const db = database.getDatabase();

        const tables = guildTables(db);
        for (const guildId of ['gone', 'kept']) {
            for (const table of tables) insert(db, table, guildId);

            db.prepare(`
                INSERT INTO playlist_tracks (playlist_id, title, url, position, added_by, added_at)
                SELECT id, guild_id, 'url', 0, 'user', 1 FROM playlists WHERE guild_id = ?
            `).run(guildId);
        }

        database.deleteGuildData('gone');

        assert.ok(tables.length > 0);
        for (const table of tables) {
            assert.deepEqual(db.prepare(`SELECT guild_id FROM ${table}`).pluck().all(), ['kept'], table);
        }
        assert.deepEqual(db.prepare('SELECT title FROM playlist_tracks').pluck().all(), ['kept']);
        database.close();
    });
});
