import type { Database } from 'better-sqlite3';
import type { Logger } from './logger/Logger.js';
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
    /** User who added the track */
    addedBy: string;
    addedAt: number;
}

/**
 * A track to store; its position and who added it are assigned when it is inserted
 */
export type NewPlaylistTrack = Omit<PlaylistTrack, 'position' | 'addedBy' | 'addedAt'>;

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
    /** User who created the playlist */
    createdBy: string;
    createdAt: number;
    tracks?: PlaylistTrack[];
}

export class PlaylistManager {
    readonly #log: Logger;
    private readonly bot: Bot;

    constructor(bot: Bot) {
        this.bot = bot;
        this.#log = bot.logger.child('Playlist');
    }

    private get db(): Database {
        return this.bot.databaseManager.getDatabase();
    }

    public getPlaylist(guildId: string, name: string): Playlist | null {
        try {
            const db = this.db;
            const playlistRow = db.prepare<[string, string], Omit<Playlist, 'tracks'>>(`
                SELECT id, guild_id as guildId, name, created_by as createdBy, created_at as createdAt
                FROM playlists
                WHERE guild_id = ? AND name = ?
            `).get(guildId, name);

            if (!playlistRow) return null;

            const playlist: Playlist = {
                id: Number(playlistRow.id),
                guildId: String(playlistRow.guildId),
                name: String(playlistRow.name),
                createdBy: String(playlistRow.createdBy),
                createdAt: Number(playlistRow.createdAt),
            };

            const tracks = db.prepare<[number], PlaylistTrack>(`
                SELECT id, playlist_id as playlistId, title, url, encoded, author, duration, position,
                    added_by as addedBy, added_at as addedAt
                FROM playlist_tracks
                WHERE playlist_id = ?
                ORDER BY position ASC
            `).all(playlist.id);

            playlist.tracks = tracks.map(t => ({
                id: t.id,
                playlistId: t.playlistId,
                title: t.title,
                url: t.url,
                encoded: t.encoded,
                author: t.author,
                duration: t.duration,
                position: t.position,
                addedBy: t.addedBy,
                addedAt: t.addedAt,
            }));

            return playlist;
        } catch (error) {
            this.#log.error('Failed to get the playlist', error, { name });
            return null;
        }
    }

    public deletePlaylist(guildId: string, name: string): boolean {
        try {
            // Tracks are removed by ON DELETE CASCADE
            return this.db.prepare('DELETE FROM playlists WHERE guild_id = ? AND name = ?').run(guildId, name).changes > 0;
        } catch (error) {
            this.#log.error('Failed to delete the playlist', error, { name });
            return false;
        }
    }

    public getPlaylists(guildId: string): Array<{ name: string; trackCount: number; createdAt: number }> {
        try {
            const rows = this.db.prepare<[string], { name: string; trackCount: number; createdAt: number }>(`
                SELECT p.name, p.created_at as createdAt, COUNT(t.id) as trackCount
                FROM playlists p
                LEFT JOIN playlist_tracks t ON p.id = t.playlist_id
                WHERE p.guild_id = ?
                GROUP BY p.id
                ORDER BY p.name ASC
            `).all(guildId);

            return rows.map(r => ({
                name: r.name,
                trackCount: Number(r.trackCount),
                createdAt: Number(r.createdAt)
            }));
        } catch (error) {
            this.#log.error('Failed to list the playlists', error);
            return [];
        }
    }

    /**
     * Save tracks as a new playlist. An existing playlist with the same name
     * (case-insensitive) is never replaced.
     *
     * @param userId - The user who creates the playlist and adds the tracks
     */
    public saveNewPlaylist(
        guildId: string,
        name: string,
        tracks: NewPlaylistTrack[],
        userId: string,
    ): SaveNewPlaylistResult {
        if (tracks.length === 0) return 'FAILED';
        if (tracks.length > PLAYLIST_TRACK_LIMIT) return 'LIMIT';

        try {
            const result = this.bot.databaseManager.executeTransaction((db) => {
                const created = db
                    .prepare('INSERT OR IGNORE INTO playlists (guild_id, name, created_by, created_at) VALUES (?, ?, ?, ?)')
                    .run(guildId, name, userId, Date.now());
                if (created.changes === 0) return 'EXISTS' as const;

                this.insertTracks(db, Number(created.lastInsertRowid), tracks, 0, userId);
                return 'SAVED' as const;
            });

            return result;
        } catch (error) {
            this.#log.error('Failed to save the playlist', error, { name });
            return 'FAILED';
        }
    }

    /**
     * Append tracks to a playlist, creating it when it does not exist.
     * Tracks beyond {@link PLAYLIST_TRACK_LIMIT} are dropped.
     *
     * @param userId - The user who adds the tracks, and who creates the playlist when it is new
     * @returns What was stored, or `null` when the database failed
     */
    public appendTracks(
        guildId: string,
        name: string,
        tracks: NewPlaylistTrack[],
        userId: string,
    ): AppendTracksResult | null {
        try {
            const result = this.bot.databaseManager.executeTransaction((db) => {
                const created = db
                    .prepare('INSERT OR IGNORE INTO playlists (guild_id, name, created_by, created_at) VALUES (?, ?, ?, ?)')
                    .run(guildId, name, userId, Date.now())
                    .changes > 0;
                const playlist = db
                    .prepare<[string, string], { id: number; name: string }>('SELECT id, name FROM playlists WHERE guild_id = ? AND name = ?')
                    .get(guildId, name);
                if (!playlist) {
                    throw new Error('The playlist is missing right after it was created');
                }
                const { id, name: storedName } = playlist;
                const count = db
                    .prepare<[number], number>('SELECT COUNT(*) FROM playlist_tracks WHERE playlist_id = ?')
                    .pluck()
                    .get(id) ?? 0;

                const accepted = tracks.slice(0, Math.max(0, PLAYLIST_TRACK_LIMIT - count));
                this.insertTracks(db, id, accepted, count, userId);

                return { name: storedName, created, added: accepted.length, total: count + accepted.length };
            });

            return result;
        } catch (error) {
            this.#log.error('Failed to append tracks to the playlist', error, { name });
            return null;
        }
    }

    /**
     * Remove the track at a zero-based index and close the gap in positions
     */
    public removeTrackFromPlaylist(playlistId: number, index: number): boolean {
        try {
            const removed = this.bot.databaseManager.executeTransaction((db) => {
                const track = db.prepare<[number, number], { id: number; position: number }>(`
                    SELECT id, position FROM playlist_tracks
                    WHERE playlist_id = ?
                    ORDER BY position ASC
                    LIMIT 1 OFFSET ?
                `).get(playlistId, index);
                if (!track) return false;

                db.prepare('DELETE FROM playlist_tracks WHERE id = ?').run(track.id);
                db.prepare('UPDATE playlist_tracks SET position = position - 1 WHERE playlist_id = ? AND position > ?')
                    .run(playlistId, track.position);

                return true;
            });

            return removed;
        } catch (error) {
            this.#log.error('Failed to remove a track from the playlist', error, { playlistId });
            return false;
        }
    }

    /**
     * Insert tracks at consecutive positions. Call inside a transaction.
     */
    private insertTracks(
        db: Database,
        playlistId: number,
        tracks: NewPlaylistTrack[],
        startPosition: number,
        userId: string,
    ): void {
        const insert = db.prepare(`
            INSERT INTO playlist_tracks (playlist_id, title, url, encoded, author, duration, position, added_by, added_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const addedAt = Date.now();

        for (const [offset, track] of tracks.entries()) {
            insert.run(
                playlistId,
                track.title,
                track.url,
                track.encoded ?? null,
                track.author ?? null,
                track.duration ?? null,
                startPosition + offset,
                userId,
                addedAt,
            );
        }
    }
}
