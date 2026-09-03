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

    public createPlaylist(guildId: string, name: string): number | null {
        const db = this.db;
        if (!db) return null;

        try {
            const stmt = db.prepare(`
                INSERT INTO playlists (guild_id, name, created_at)
                VALUES (?, ?, ?)
            `);
            const info = stmt.run(guildId, name, Date.now());
            return info.lastInsertRowid as number;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error creating playlist ${name}: ${error}`);
            return null;
        }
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

    public saveCurrentQueue(guildId: string, name: string, tracks: Omit<PlaylistTrack, 'position'>[]): boolean {
        const db = this.db;
        if (!db || tracks.length === 0 || tracks.length > PLAYLIST_TRACK_LIMIT) return false;

        try {
            const insertTrack = db.prepare(`
                INSERT INTO playlist_tracks (playlist_id, title, url, encoded, author, duration, position)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `);

            const replacePlaylist = db.transaction(() => {
                db.prepare('DELETE FROM playlists WHERE guild_id = ? AND name = ?').run(guildId, name);

                const playlistInfo = db.prepare(`
                    INSERT INTO playlists (guild_id, name, created_at)
                    VALUES (?, ?, ?)
                `).run(guildId, name, Date.now());
                const playlistId = Number(playlistInfo.lastInsertRowid);

                for (let i = 0; i < tracks.length; i++) {
                    const track = tracks[i];
                    insertTrack.run(
                        playlistId,
                        track.title,
                        track.url,
                        track.encoded ?? null,
                        track.author ?? null,
                        track.duration ?? null,
                        i
                    );
                }
            });

            replacePlaylist();

            return true;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error saving queue to playlist ${name}: ${error}`);
            return false;
        }
    }

    public addTrackToPlaylist(playlistId: number, track: Omit<PlaylistTrack, 'position'>): boolean {
        const db = this.db;
        if (!db) return false;

        try {
            const countRow = db.prepare('SELECT COUNT(*) as count FROM playlist_tracks WHERE playlist_id = ?').get(playlistId) as { count: number };
            if (countRow.count >= PLAYLIST_TRACK_LIMIT) return false;

            const position = countRow.count;

            db.prepare(`
                INSERT INTO playlist_tracks (playlist_id, title, url, encoded, author, duration, position)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
                playlistId,
                track.title,
                track.url,
                track.encoded ?? null,
                track.author ?? null,
                track.duration ?? null,
                position
            );

            return true;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error adding track to playlist ${playlistId}: ${error}`);
            return false;
        }
    }

    public removeTrackFromPlaylist(playlistId: number, index: number): boolean {
        const db = this.db;
        if (!db) return false;

        try {
            const track = db.prepare(`
                SELECT id FROM playlist_tracks
                WHERE playlist_id = ?
                ORDER BY position ASC
                LIMIT 1 OFFSET ?
            `).get(playlistId, index) as { id: number } | undefined;

            if (!track) return false;

            db.prepare('DELETE FROM playlist_tracks WHERE id = ?').run(track.id);

            const tracks = db.prepare(`
                SELECT id FROM playlist_tracks
                WHERE playlist_id = ?
                ORDER BY position ASC
            `).all(playlistId) as { id: number }[];

            const updateStmt = db.prepare('UPDATE playlist_tracks SET position = ? WHERE id = ?');
            db.transaction(() => {
                for (let i = 0; i < tracks.length; i++) {
                    updateStmt.run(i, tracks[i].id);
                }
            })();

            return true;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[PlaylistManager] Error removing track from playlist ${playlistId}: ${error}`);
            return false;
        }
    }
}
