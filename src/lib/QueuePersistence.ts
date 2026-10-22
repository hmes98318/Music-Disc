import { ChannelType, ShardClientUtil } from 'discord.js';

import { RadioSession } from './RadioSession.js';
import { resolveStoredTracks } from '../utils/functions/trackResolver.js';

import type { Client } from 'discord.js';
import type { Player, Track } from 'lavashark';
import type { Bot, QueueTableRow } from '../@types/index.js';
import type { StoredTrack } from '../utils/functions/trackResolver.js';


/**
 * Persisted queue data structure
 */
interface PersistedQueue {
    guildId: string;
    voiceChannelId: string;
    textChannelId: string;
    tracks: SerializedTrack[];
    volume: number;
    repeatMode: number;
    paused: boolean;
    position: number;
}

/**
 * Serialized track structure for storage
 */
interface SerializedTrack {
    track: string;
    info: {
        identifier: string;
        title: string;
        author: string;
        length: number;
        uri: string;
        sourceName: string;
        isSeekable: boolean;
        isStream: boolean;
    };
    requesterId: string;
    requesterTag: string;
}

/**
 * Convert a serialized track into the shape the track resolver understands
 */
const toStoredTrack = (track: SerializedTrack): StoredTrack => ({
    encoded: track.track,
    url: track.info.uri,
    title: track.info.title,
    author: track.info.author,
    identifier: track.info.identifier,
    durationMs: track.info.length,
});

/**
 * Manager for persisting queue state to SQLite database
 */
export class QueuePersistence {
    private static readonly PERIODIC_SAVE_INTERVAL = 30_000; // 30 seconds

    private bot: Bot;
    private periodicSaveTimers: Map<string, ReturnType<typeof setInterval>> = new Map();
    /** Guilds whose queue is being restored: their player does not hold the persisted state yet */
    private readonly restoringGuilds: Set<string> = new Set();
    private isFrozen: boolean = false;

    constructor(bot: Bot) {
        this.bot = bot;
    }

    /**
     * Initialize queue persistence after shared database setup.
     */
    public initialize(): void {
        if (!this.bot.config.queuePersistence.enabled) {
            this.bot.logger.log(this.bot.shardId, '[QueuePersistence] Queue persistence is disabled.');
            return;
        }

        if (!this.bot.databaseManager?.getDatabase()) {
            this.bot.logger.error(this.bot.shardId, '[QueuePersistence] Database is not initialized.');
            return;
        }

        this.bot.logger.log(this.bot.shardId, '[QueuePersistence] Queue persistence initialized.');
    }

    /**
     * Keep the persisted queues as they are for the rest of the process: nothing is saved
     * or deleted anymore. The shutdown calls this after its last save, so that the players
     * it destroys cannot change what is restored at the next start.
     */
    public freeze(): void {
        this.stopAllPeriodicSaves();
        this.isFrozen = true;
    }

    /**
     * Save a player's queue state to the database.
     * Does nothing while the guild's queue is still being restored.
     * The database is written before the returned promise is handed out.
     * @param player - Player instance to save
     */
    public async saveQueue(player: Player): Promise<void> {
        if (this.isFrozen || this.restoringGuilds.has(player.guildId)) {
            return;
        }

        if (!this.bot.config.queuePersistence.enabled || !this.bot.databaseManager?.getDatabase()) {
            return;
        }

        try {
            const currentTrack = RadioSession.isActive(player)
                ? null
                : player.current;
            const queuedTracks = player.queue.tracks;

            // Radio is an ephemeral request rather than persisted queue state.
            if (!currentTrack && queuedTracks.length === 0) {
                this.deleteQueue(player.guildId);
                return;
            }

            const serializeTrack = (track: Track): SerializedTrack | null => {
                if (!track) return null;
                const encodedTrack = ('encoded' in track && typeof track.encoded === 'string') ? track.encoded : ((track as any).track ?? '');
                return {
                    track: encodedTrack,
                    info: {
                        identifier: track.identifier || '',
                        title: track.title || '',
                        author: track.author || '',
                        length: typeof track.duration === 'number' ? track.duration : (track.duration?.value ?? 0),
                        uri: track.uri || '',
                        sourceName: (track as any).sourceName || 'youtube',
                        isSeekable: track.isSeekable ?? true,
                        isStream: track.isStream ?? false
                    },
                    requesterId: track.requester?.id || '',
                    requesterTag: track.requester?.tag || ''
                };
            };

            // Include current track at front of saved tracks list
            const serializedTracks: SerializedTrack[] = [];

            const currentSerialized = currentTrack
                ? serializeTrack(currentTrack)
                : null;
            if (currentSerialized) {
                serializedTracks.push(currentSerialized);
            }

            // Append queue tracks
            for (const track of queuedTracks) {
                const s = serializeTrack(track as Track);
                if (s) serializedTracks.push(s);
            }

            const currentVolume = player.volume ?? (player.setting as any)?.volume ?? this.bot.guildVolumeManager?.get(player.guildId) ?? this.bot.config.bot.volume.default;

            const queueData: PersistedQueue = {
                guildId: player.guildId,
                voiceChannelId: player.voiceChannelId || '',
                textChannelId: player.textChannelId || '',
                tracks: serializedTracks,
                volume: currentVolume,
                repeatMode: player.repeatMode,
                paused: currentTrack ? player.paused : false,
                position: currentTrack ? player.position : 0
            };

            this.bot.databaseManager.executeTransaction(
                (db, data: PersistedQueue) => {
                    // The tracks change rarely: the row is left alone when nothing in it differs
                    db.prepare(`
                        INSERT INTO queues (guild_id, voice_channel_id, text_channel_id, tracks)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(guild_id) DO UPDATE SET
                            voice_channel_id = excluded.voice_channel_id,
                            text_channel_id = excluded.text_channel_id,
                            tracks = excluded.tracks
                        WHERE (voice_channel_id, text_channel_id, tracks)
                            IS NOT (excluded.voice_channel_id, excluded.text_channel_id, excluded.tracks)
                    `).run(
                        data.guildId,
                        data.voiceChannelId,
                        data.textChannelId,
                        JSON.stringify(data.tracks)
                    );
                    db.prepare(`
                        INSERT OR REPLACE INTO queue_playback (guild_id, volume, repeat_mode, paused, position)
                        VALUES (?, ?, ?, ?, ?)
                    `).run(
                        data.guildId,
                        data.volume,
                        data.repeatMode,
                        data.paused ? 1 : 0,
                        data.position
                    );
                },
                queueData
            );

            this.bot.logger.log(this.bot.shardId, `[QueuePersistence] Saved queue for guild ${player.guildId} (${serializedTracks.length} tracks)`);
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to save queue for guild ${player.guildId}: ${error}`);
        }
    }

    /**
     * Load the persisted queues of the guilds that belong to this shard.
     * Guilds of other shards are not in this shard's cache and are restored by their own shard.
     * @param client - Discord client instance
     * @returns Array of persisted queue data
     */
    public loadQueues(client: Client): PersistedQueue[] {
        const db = this.bot.databaseManager?.getDatabase();
        if (!this.bot.config.queuePersistence.enabled || !db) {
            return [];
        }

        try {
            const stmt = db.prepare(`
                SELECT
                    guild_id,
                    voice_channel_id,
                    text_channel_id,
                    tracks,
                    volume,
                    repeat_mode,
                    paused,
                    position
                FROM queues
                JOIN queue_playback USING (guild_id)
            `);
            const rows = stmt.all() as QueueTableRow[];

            const queues: PersistedQueue[] = [];

            for (const row of rows) {
                if (!this.belongsToShard(client, row.guild_id)) {
                    continue;
                }

                try {
                    queues.push({
                        guildId: row.guild_id,
                        voiceChannelId: row.voice_channel_id,
                        textChannelId: row.text_channel_id,
                        tracks: JSON.parse(row.tracks),
                        volume: row.volume,
                        repeatMode: row.repeat_mode,
                        paused: row.paused === 1,
                        position: row.position
                    });
                } catch (parseError) {
                    this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Corrupted queue data for guild ${row.guild_id}, skipping: ${parseError}`);
                    this.deleteQueue(row.guild_id);
                }
            }

            this.bot.logger.log(this.bot.shardId, `[QueuePersistence] Loaded ${queues.length} persisted queue(s)`);

            return queues;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to load queues: ${error}`);
            return [];
        }
    }

    /**
     * Delete the persisted queues of the guilds that belong to this shard.
     * Queues of other shards are left to their own shard.
     * @param client - Discord client instance
     * @returns Number of deleted queues
     */
    public clearQueues(client: Client): number {
        const db = this.bot.databaseManager?.getDatabase();
        if (this.isFrozen || !this.bot.config.queuePersistence.enabled || !db) {
            return 0;
        }

        try {
            const rows = db.prepare('SELECT guild_id FROM queues').all() as Pick<QueueTableRow, 'guild_id'>[];
            const guildIds = rows
                .map((row) => row.guild_id)
                .filter((guildId) => this.belongsToShard(client, guildId));

            this.bot.databaseManager?.executeTransaction((database, ids: string[]) => {
                const statement = database.prepare('DELETE FROM queues WHERE guild_id = ?');
                for (const id of ids) {
                    statement.run(id);
                }
            }, guildIds);

            if (guildIds.length > 0) {
                this.bot.logger.log(this.bot.shardId, `[QueuePersistence] Deleted ${guildIds.length} persisted queue(s)`);
            }
            return guildIds.length;
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to delete persisted queues: ${error}`);
            return 0;
        }
    }

    /**
     * Whether a guild is served by this shard
     */
    private belongsToShard(client: Client, guildId: string): boolean {
        const shardId = client.shard?.ids[0] ?? 0;
        const shardCount = client.shard?.count ?? 1;
        return shardCount <= 1 || ShardClientUtil.shardIdForGuildId(guildId, shardCount) === shardId;
    }

    /**
     * Restore a persisted queue to a player
     * @param client - Discord client instance
     * @param queueData - Persisted queue data
     */
    public async restoreQueue(client: Client, queueData: PersistedQueue): Promise<void> {
        this.restoringGuilds.add(queueData.guildId);

        try {
            const guild = client.guilds.cache.get(queueData.guildId);
            if (!guild) {
                this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Guild ${queueData.guildId} not found, skipping queue restore`);
                this.deleteQueue(queueData.guildId);
                return;
            }

            const voiceChannel = guild.channels.cache.get(queueData.voiceChannelId);
            if (!voiceChannel || !voiceChannel.isVoiceBased()) {
                this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Voice channel ${queueData.voiceChannelId} not found or not voice-based, skipping queue restore`);
                this.deleteQueue(queueData.guildId);
                return;
            }

            // Check if there are any members in the voice channel (excluding bots)
            const hasMembers = voiceChannel.members.filter(m => !m.user.bot).size > 0;
            if (!hasMembers) {
                this.bot.logger.log(this.bot.shardId, `[QueuePersistence] No members in voice channel ${queueData.voiceChannelId}, skipping queue restore`);
                return;
            }

            // Create or get player
            let player = client.lavashark.players.get(queueData.guildId);
            if (!player) {
                player = client.lavashark.createPlayer({
                    guildId: queueData.guildId,
                    voiceChannelId: queueData.voiceChannelId,
                    textChannelId: queueData.textChannelId,
                    selfDeaf: true,
                    selfMute: false
                });
            }

            if (!player.setting) {
                player.setting = {
                    queuePage: null,
                    volume: null,
                    fairQueueRotation: []
                };
            }

            // Initialize dashboard if text channel is available
            const textChannel = guild.channels.cache.get(queueData.textChannelId);
            if (textChannel && (textChannel.type === ChannelType.GuildText || textChannel.type === ChannelType.GuildAnnouncement)) {
                try {
                    await client.dashboard.initialize(textChannel, player);
                } catch (error) {
                    this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to initialize dashboard for guild ${queueData.guildId}: ${error}`);
                }
            }

            const { resolved } = await resolveStoredTracks(
                client.lavashark,
                queueData.tracks.map(toStoredTrack),
            );
            // The player may be destroyed by now; the persisted queue stays for the next start
            if (client.shutdown?.isActive) {
                return;
            }

            for (const { index, track } of resolved) {
                const { requesterId, requesterTag } = queueData.tracks[index];
                track.setRequester(
                    { id: requesterId, tag: requesterTag } as unknown as Parameters<Track['setRequester']>[0],
                );
                player.queue.add(track);
            }

            // Restore settings
            player.setRepeatMode(queueData.repeatMode);

            // Connect and play
            await player.connect();
            if (!player.playing && !player.paused && player.queue.tracks.length > 0) {
                await player.play();
            }

            if (queueData.paused && player.playing) {
                await player.pause();
            }

            // Set volume after playback starts
            if (!player.setting) {
                player.setting = { queuePage: null, volume: queueData.volume, fairQueueRotation: [] };
            } else {
                player.setting.volume = queueData.volume;
            }
            await player.setVolume(queueData.volume);

            // Seek to saved position after playback starts
            if (queueData.position > 0) {
                // Wait briefly for the player to initialize playback before seeking
                await new Promise(resolve => setTimeout(resolve, 2000));
                if (client.shutdown?.isActive) {
                    return;
                }

                try {
                    if (player.playing || player.paused) {
                        await player.seek(queueData.position);
                        this.bot.logger.log(this.bot.shardId, `[QueuePersistence] Seeked to position ${queueData.position}ms for guild ${queueData.guildId}`);
                    }
                } catch (error) {
                    this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to seek to position for guild ${queueData.guildId}: ${error}`);
                }
            }

            this.bot.logger.log(this.bot.shardId, `[QueuePersistence] Restored queue for guild ${queueData.guildId} (${queueData.tracks.length} tracks)`);
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to restore queue for guild ${queueData.guildId}: ${error}`);
        } finally {
            this.restoringGuilds.delete(queueData.guildId);
        }
    }

    /**
     * Check if any persisted queues exist for a specific voice channel
     * @param voiceChannelId - Voice channel ID to check
     * @returns true if a persisted queue exists for this channel
     */
    public hasPersistedQueueForChannel(voiceChannelId: string): boolean {
        const db = this.bot.databaseManager?.getDatabase();
        if (!this.bot.config.queuePersistence.enabled || !db) {
            return false;
        }

        try {
            const stmt = db.prepare('SELECT COUNT(*) as count FROM queues WHERE voice_channel_id = ?');
            const row = stmt.get(voiceChannelId) as { count: number };
            return row.count > 0;
        } catch {
            return false;
        }
    }

    /**
     * Delete a persisted queue from the database
     * @param guildId - Guild ID
     */
    public deleteQueue(guildId: string): void {
        if (this.isFrozen || !this.bot.config.queuePersistence.enabled || !this.bot.databaseManager?.getDatabase()) {
            return;
        }

        try {
            this.bot.databaseManager.executeTransaction((db, id: string) => {
                db.prepare('DELETE FROM queues WHERE guild_id = ?').run(id);
            }, guildId);

            this.bot.logger.log(this.bot.shardId, `[QueuePersistence] Deleted queue for guild ${guildId}`);
        } catch (error) {
            this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Failed to delete queue for guild ${guildId}: ${error}`);
        }
    }

    /**
     * Start periodic position saving for a player
     * @param player - Player instance to periodically save
     */
    public startPeriodicSave(player: Player): void {
        if (this.isFrozen || !this.bot.config.queuePersistence.enabled || !this.bot.databaseManager?.getDatabase()) {
            return;
        }

        // Clear any existing timer for this guild
        this.stopPeriodicSave(player.guildId);

        const timer = setInterval(async () => {
            try {
                if (player.playing && player.current) {
                    await this.saveQueue(player);
                }
            } catch (error) {
                this.bot.logger.error(this.bot.shardId, `[QueuePersistence] Periodic save failed for guild ${player.guildId}: ${error}`);
            }
        }, QueuePersistence.PERIODIC_SAVE_INTERVAL);

        this.periodicSaveTimers.set(player.guildId, timer);
    }

    /**
     * Stop periodic position saving for a guild
     * @param guildId - Guild ID
     */
    public stopPeriodicSave(guildId: string): void {
        const timer = this.periodicSaveTimers.get(guildId);
        if (timer) {
            clearInterval(timer);
            this.periodicSaveTimers.delete(guildId);
        }
    }

    /**
     * Stop all periodic save timers
     */
    public stopAllPeriodicSaves(): void {
        for (const [guildId, timer] of this.periodicSaveTimers) {
            clearInterval(timer);
            this.periodicSaveTimers.delete(guildId);
        }
    }

    /**
     * Stop periodic queue save timers.
     */
    public close(): void {
        this.stopAllPeriodicSaves();
    }
}
