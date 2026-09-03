import type { Database } from 'better-sqlite3';
import type { Bot } from '../@types/index.js';


export const PLAYLIST_TRACK_LIMIT = 500;

export interface PlaylistTrack {
    id?: number;
    playlistId?: number;
    title: string;
    url: string;
    encoded?: string | null;
    author?: string | null;
    duration?: number | null;
    position: number;
}



/**
 * A track to store; its position is assigned when it is inserted
 */
export type NewPlaylistTrack = Omit<PlaylistTrack, 'position'>;

export type SaveNewPlaylistResult = 'SAVED' | 'EXISTS' | 'LIMIT' | 'FAILED';

export interface AppendTracksResult {
    /** Name the playlist was created with; may differ in case from the requested name */
    name: string;
    /** The playlist did not exist before */
    created: boolean;
    added: number;
    /** Tracks in the playlist after the append */
    total: number;
}

export interface Playlist {
    id: number;
    guildId: string;
    name: string;
    createdAt: number;
    tracks?: PlaylistTrack[];
}

export class PlaylistManager {
    private readonly bot: Bot;

    constructor(bot: Bot) {
        this.bot = bot;
    }

    private get db(): Database | null {
        return this.bot.databaseManager?.getDatabase() || null;
    }

    public getPlaylist(guildId: string, name: string): Playlist | null {
        const db = this.db;
        if (!db) return null;

        try {
            const playlistRow = db.prepare(`
                SELECT id, guild_id as guildId, name, created_at as createdAt
                FROM playlists
                WHERE guild_id = ? AND name = ?
            `).get(guildId, name) as any;

            if (!playlistRow) return null;

            const playlist: Playlist = {
                id: Number(playlistRow.id),
                guildId: String(playlistRow.guildId),
                name: String(playlistRow.name),
                createdAt: Number(playlistRow.createdAt),
            };

            const tracks = db.prepare(`
                SELECT id, playlist_id as playlistId, title, url, encoded, author, duration, position
                FROM playlist_tracks
                WHERE playlist_id = ?
                ORDER BY position ASC
            `).all(playlist.id) as any[];

            playlist.tracks = tracks.map(t => ({
                id: t.id,
                playlistId: t.playlistId,
                title: t.title,
                url: t.url,
                encoded: t.encoded,
                author: t.author,
                duration: t.duration,
                position: t.position
            }));

            return playlist;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error getting playlist ${name}: ${error}`);
            return null;
        }
    }

    public deletePlaylist(guildId: string, name: string): boolean {
        const db = this.db;
        if (!db) return false;

        try {
            const playlist = this.getPlaylist(guildId, name);
            if (!playlist) return false;

            db.prepare('DELETE FROM playlists WHERE id = ?').run(playlist.id);
            return true;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error deleting playlist ${name}: ${error}`);
            return false;
        }
    }

    public getPlaylists(guildId: string): Array<{ name: string; trackCount: number; createdAt: number }> {
        const db = this.db;
        if (!db) return [];

        try {
            const rows = db.prepare(`
                SELECT p.name, p.created_at as createdAt, COUNT(t.id) as trackCount
                FROM playlists p
                LEFT JOIN playlist_tracks t ON p.id = t.playlist_id
                WHERE p.guild_id = ?
                GROUP BY p.id
                ORDER BY p.name ASC
            `).all(guildId) as any[];

            return rows.map(r => ({
                name: r.name,
                trackCount: Number(r.trackCount),
                createdAt: Number(r.createdAt)
            }));
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error listing playlists: ${error}`);
            return [];
        }
    }

    /**
     * Save tracks as a new playlist. An existing playlist with the same name
     * (case-insensitive) is never replaced.
     */
    public saveNewPlaylist(guildId: string, name: string, tracks: NewPlaylistTrack[]): SaveNewPlaylistResult {
        if (tracks.length === 0) return 'FAILED';
        if (tracks.length > PLAYLIST_TRACK_LIMIT) return 'LIMIT';

        try {
            const result = this.bot.databaseManager?.executeTransaction((db) => {
                const created = db
                    .prepare('INSERT OR IGNORE INTO playlists (guild_id, name, created_at) VALUES (?, ?, ?)')
                    .run(guildId, name, Date.now());
                if (created.changes === 0) return 'EXISTS' as const;

                this.insertTracks(db, Number(created.lastInsertRowid), tracks, 0);
                return 'SAVED' as const;
            });

            return result ?? 'FAILED';
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error saving playlist ${name}: ${error}`);
            return 'FAILED';
        }
    }

    /**
     * Append tracks to a playlist, creating it when it does not exist.
     * Tracks beyond {@link PLAYLIST_TRACK_LIMIT} are dropped.
     *
     * @returns What was stored, or `null` when the database failed
     */
    public appendTracks(guildId: string, name: string, tracks: NewPlaylistTrack[]): AppendTracksResult | null {
        try {
            const result = this.bot.databaseManager?.executeTransaction((db) => {
                const created = db
                    .prepare('INSERT OR IGNORE INTO playlists (guild_id, name, created_at) VALUES (?, ?, ?)')
                    .run(guildId, name, Date.now())
                    .changes > 0;
                const { id, name: storedName } = db
                    .prepare('SELECT id, name FROM playlists WHERE guild_id = ? AND name = ?')
                    .get(guildId, name) as { id: number; name: string };
                const { count } = db
                    .prepare('SELECT COUNT(*) AS count FROM playlist_tracks WHERE playlist_id = ?')
                    .get(id) as { count: number };

                const accepted = tracks.slice(0, Math.max(0, PLAYLIST_TRACK_LIMIT - count));
                this.insertTracks(db, id, accepted, count);

                return { name: storedName, created, added: accepted.length, total: count + accepted.length };
            });

            return result ?? null;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error appending tracks to playlist ${name}: ${error}`);
            return null;
        }
    }

    /**
     * Remove the track at a zero-based index and close the gap in positions
     */
    public removeTrackFromPlaylist(playlistId: number, index: number): boolean {
        try {
            const removed = this.bot.databaseManager?.executeTransaction((db) => {
                const track = db.prepare(`
                    SELECT id, position FROM playlist_tracks
                    WHERE playlist_id = ?
                    ORDER BY position ASC
                    LIMIT 1 OFFSET ?
                `).get(playlistId, index) as { id: number; position: number } | undefined;
                if (!track) return false;

                db.prepare('DELETE FROM playlist_tracks WHERE id = ?').run(track.id);
                db.prepare('UPDATE playlist_tracks SET position = position - 1 WHERE playlist_id = ? AND position > ?')
                    .run(playlistId, track.position);

                return true;
            });

            return removed ?? false;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error removing track from playlist ${playlistId}: ${error}`);
            return false;
        }
    }

    /**
     * Insert tracks at consecutive positions. Call inside a transaction.
     */
    private insertTracks(db: Database, playlistId: number, tracks: NewPlaylistTrack[], startPosition: number): void {
        const insert = db.prepare(`
            INSERT INTO playlist_tracks (playlist_id, title, url, encoded, author, duration, position)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        for (const [offset, track] of tracks.entries()) {
            insert.run(
                playlistId,
                track.title,
                track.url,
                track.encoded ?? null,
                track.author ?? null,
                track.duration ?? null,
                startPosition + offset,
            );
        }
    }
}
