import { ChannelType, ShardClientUtil } from 'discord.js';
import { Track } from 'lavashark';

import { RadioSession } from './RadioSession.js';
import { resolveStoredTracks } from '../utils/functions/trackResolver.js';
import { isRecord } from '../utils/functions/isRecord.js';
import { toRestoredRequester } from '../utils/functions/toRequester.js';

import type { Logger } from './logger/Logger.js';
import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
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

/** A track of a player, resolved or not */
type QueuedTrack = Player['queue']['tracks'][number];

/**
 * Whether a saved entry has everything that restoring it reads
 */
const isSerializedTrack = (value: unknown): value is SerializedTrack => {
    if (!isRecord(value) || !isRecord(value.info)) return false;

    const { info } = value;
    return ['track', 'requesterId', 'requesterTag'].every((key) => typeof value[key] === 'string')
        && ['identifier', 'title', 'author', 'uri'].every((key) => typeof info[key] === 'string')
        && typeof info.length === 'number';
};

/**
 * Read the saved track list of a queue
 *
 * @throws When it is not a list of tracks
 */
const parseTracks = (json: string): SerializedTrack[] => {
    const tracks: unknown = JSON.parse(json);
    if (!Array.isArray(tracks) || !tracks.every(isSerializedTrack)) {
        throw new TypeError('The saved track list has an unknown shape');
    }
    return tracks;
};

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
    readonly #log: Logger;
    private periodicSaveTimers: Map<string, ReturnType<typeof setInterval>> = new Map();
    /** Guilds whose queue is being restored: their player does not hold the persisted state yet */
    private readonly restoringGuilds: Set<string> = new Set();
    private isFrozen: boolean = false;

    constructor(bot: Bot) {
        this.bot = bot;
        this.#log = bot.logger.child('Queue');
    }

    /**
     * Initialize queue persistence after shared database setup.
     */
    public initialize(): void {
        if (!this.bot.config.queuePersistence.enabled) {
            this.#log.info('Queue persistence is disabled');
            return;
        }

        this.#log.debug('Queue persistence initialized');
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

        if (!this.bot.config.queuePersistence.enabled) {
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

            const serializeTrack = (track: QueuedTrack): SerializedTrack => {
                const encodedTrack = 'encoded' in track ? track.encoded : '';
                return {
                    track: encodedTrack,
                    info: {
                        identifier: 'identifier' in track ? track.identifier : '',
                        title: track.title || '',
                        author: track.author || '',
                        length: typeof track.duration === 'number' ? track.duration : (track.duration?.value ?? 0),
                        uri: track.uri || '',
                        sourceName: track.source || 'youtube',
                        isSeekable: 'isSeekable' in track ? track.isSeekable : true,
                        isStream: 'isStream' in track ? track.isStream : false
                    },
                    requesterId: track.requester?.id || '',
                    requesterTag: track.requester?.tag || ''
                };
            };

            // Include current track at front of saved tracks list
            const serializedTracks: SerializedTrack[] = [];

            if (currentTrack) {
                serializedTracks.push(serializeTrack(currentTrack));
            }

            // Append queue tracks
            for (const track of queuedTracks) {
                serializedTracks.push(serializeTrack(track));
            }

            const currentVolume = player.volume ?? player.setting?.volume ?? this.bot.guildVolumeManager.get(player.guildId) ?? this.bot.config.bot.volume.default;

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

            this.#log.debug('Queue saved', { guildId: player.guildId, tracks: serializedTracks.length });
        } catch (error) {
            this.#log.error('Failed to save the queue', error, { guildId: player.guildId });
        }
    }

    /**
     * Load the persisted queues of the guilds that belong to this shard.
     * Guilds of other shards are not in this shard's cache and are restored by their own shard.
     * @param client - Discord client instance
     * @returns Array of persisted queue data
     */
    public loadQueues(client: Client): PersistedQueue[] {
        if (!this.bot.config.queuePersistence.enabled) {
            return [];
        }

        try {
            const db = this.bot.databaseManager.getDatabase();
            const stmt = db.prepare<[], QueueTableRow>(`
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
            const rows = stmt.all();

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
                        tracks: parseTracks(row.tracks),
                        volume: row.volume,
                        repeatMode: row.repeat_mode,
                        paused: row.paused === 1,
                        position: row.position
                    });
                } catch (parseError) {
                    this.#log.error('Corrupted queue data, skipping it', parseError, { guildId: row.guild_id });
                    this.deleteQueue(row.guild_id);
                }
            }

            this.#log.info('Loaded saved queues', { count: queues.length });

            return queues;
        } catch (error) {
            this.#log.error('Failed to load the saved queues', error);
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
        if (this.isFrozen || !this.bot.config.queuePersistence.enabled) {
            return 0;
        }

        try {
            const db = this.bot.databaseManager.getDatabase();
            const rows = db.prepare<[], Pick<QueueTableRow, 'guild_id'>>('SELECT guild_id FROM queues').all();
            const guildIds = rows
                .map((row) => row.guild_id)
                .filter((guildId) => this.belongsToShard(client, guildId));

            this.bot.databaseManager.executeTransaction((database, ids: string[]) => {
                const statement = database.prepare('DELETE FROM queues WHERE guild_id = ?');
                for (const id of ids) {
                    statement.run(id);
                }
            }, guildIds);

            if (guildIds.length > 0) {
                this.#log.info('Deleted saved queues', { count: guildIds.length });
            }
            return guildIds.length;
        } catch (error) {
            this.#log.error('Failed to delete saved queues', error);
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
                this.#log.warn('Server not found, queue not restored', { guildId: queueData.guildId });
                this.deleteQueue(queueData.guildId);
                return;
            }

            const voiceChannel = guild.channels.cache.get(queueData.voiceChannelId);
            if (!voiceChannel || !voiceChannel.isVoiceBased()) {
                this.#log.warn('Voice channel not usable, queue not restored', { channelId: queueData.voiceChannelId });
                this.deleteQueue(queueData.guildId);
                return;
            }

            // Check if there are any members in the voice channel (excluding bots)
            const hasMembers = voiceChannel.members.filter(m => !m.user.bot).size > 0;
            if (!hasMembers) {
                this.#log.info('Nobody in the voice channel, queue not restored', { channelId: queueData.voiceChannelId });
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
                    this.#log.error('Failed to initialize the dashboard', error, { guildId: queueData.guildId });
                }
            }

            const { resolved } = await resolveStoredTracks(
                client.lavashark,
                queueData.tracks.map(toStoredTrack),
            );
            // The player may be destroyed by now; the persisted queue stays for the next start
            if (client.shutdown.isActive) {
                return;
            }

            for (const { index, track } of resolved) {
                const { requesterId, requesterTag } = queueData.tracks[index];
                track.setRequester(toRestoredRequester(requesterId, requesterTag));
                player.queue.add(track);
            }

            // Restore settings
            player.setRepeatMode(queueData.repeatMode);

            // Connect and play
            await player.connect();

            // Set before playback starts, or it begins at the player's default volume
            if (!player.setting) {
                player.setting = { queuePage: null, volume: queueData.volume, fairQueueRotation: [] };
            } else {
                player.setting.volume = queueData.volume;
            }
            await player.setVolume(queueData.volume);

            if (!player.playing && !player.paused && player.queue.tracks.length > 0) {
                // The saved position belongs to the first saved track, and a live stream has none.
                // LavaShark keeps it for the next track when one cannot be resolved, so it is
                // given for a resolved track only.
                const first = resolved[0]?.index === 0 ? resolved[0].track : null;
                await player.play({
                    startTime: first instanceof Track && !first.isStream ? queueData.position : 0,
                    paused: queueData.paused
                });
            }

            this.#log.info('Queue restored', { guildId: queueData.guildId, tracks: queueData.tracks.length });
        } catch (error) {
            this.#log.error('Failed to restore the queue', error, { guildId: queueData.guildId });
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
        if (!this.bot.config.queuePersistence.enabled) {
            return false;
        }

        try {
            const db = this.bot.databaseManager.getDatabase();
            const stmt = db.prepare<[string], { count: number }>('SELECT COUNT(*) as count FROM queues WHERE voice_channel_id = ?');
            return (stmt.get(voiceChannelId)?.count ?? 0) > 0;
        } catch {
            return false;
        }
    }

    /**
     * Delete a persisted queue from the database
     * @param guildId - Guild ID
     */
    public deleteQueue(guildId: string): void {
        if (this.isFrozen || !this.bot.config.queuePersistence.enabled) {
            return;
        }

        try {
            this.bot.databaseManager.executeTransaction((db, id: string) => {
                db.prepare('DELETE FROM queues WHERE guild_id = ?').run(id);
            }, guildId);

            this.#log.debug('Deleted the saved queue', { guildId });
        } catch (error) {
            this.#log.error('Failed to delete the saved queue', error, { guildId });
        }
    }

    /**
     * Start periodic position saving for a player
     * @param player - Player instance to periodically save
     */
    public startPeriodicSave(player: Player): void {
        if (this.isFrozen || !this.bot.config.queuePersistence.enabled) {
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
                this.#log.error('Periodic queue save failed', error, { guildId: player.guildId });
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
