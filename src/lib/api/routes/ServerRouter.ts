import { ShardOperationError } from '../../shard/ShardSupervisor.js';
import { noContent, ok, problem } from '../http.js';
import { guildIdParamsSchema, serverListQuerySchema } from '../validators/schemas.js';
import { validateParams, validateQuery } from '../validators/validate.js';
import { BaseRouter } from './BaseRouter.js';

import type { Request, Response } from 'express';
import type { VoiceChannel } from 'discord.js';


/**
 * Handles Discord server (guild) management routes:
 *   GET    /api/servers          - List paginated guild summaries, optionally of one shard
 *   GET    /api/servers/:guildID - Guild detail, playback state, and voice snapshot
 *   DELETE /api/servers/:guildID - Make the bot leave a guild
 */
export class ServerRouter extends BaseRouter {
    constructor(...args: ConstructorParameters<typeof BaseRouter>) {
        super(...args);
        this.registerRoutes();
    }

    protected registerRoutes(): void {
        this.router.get('/', this.#list.bind(this));
        this.router.get('/:guildID', this.#detail.bind(this));
        this.router.delete('/:guildID', this.#leave.bind(this));
    }

    /**
     * GET /api/servers
     * Returns a paginated array of guilds with their metadata and whether music is active.
     * Shards that are not running are left out and listed in `offlineShardIds`.
     */
    async #list(req: Request, res: Response): Promise<Response> {
        const query = validateQuery(serverListQuerySchema, req, res);
        if (!query) return res as unknown as Response;

        if (query.shardId !== undefined && !this.shardSupervisor.get(query.shardId)) {
            return problem(res, {
                status: 404,
                title: 'Shard not found',
                detail: `Shard ${query.shardId} does not exist.`,
                code: 'SHARD_NOT_FOUND',
            });
        }

        try {
            const outcome = await this.shardSupervisor.evalAll((client) => {
                const allServers = client.guilds.cache.map((guild) => ({
                    id: guild.id,
                    name: guild.name,
                    memberCount: guild.memberCount,
                    iconUrl: guild.iconURL(),
                    shardId: client.shard?.ids[0] ?? -1,
                }));

                // A player that only waits in a voice channel is idle
                const playingServers = new Set(Array.from(client.lavashark.players.values())
                    .filter((player) => player.playing && !player.paused)
                    .map((player) => player.guildId));

                return allServers.map((server) => ({
                    ...server,
                    isPlaying: playingServers.has(server.id),
                }));
            }, undefined, query.shardId === undefined ? undefined : [query.shardId]);

            const servers = outcome.results
                .flatMap((result) => result.value)
                .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));

            const filteredServers = servers.filter((server) => {
                if (query.playing !== undefined && server.isPlaying !== query.playing) {
                    return false;
                }

                if (query.guildId && server.id !== query.guildId) {
                    return false;
                }

                return true;
            });

            const totalItems = filteredServers.length;
            const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);
            const startIndex = (query.page - 1) * query.pageSize;
            const items = filteredServers.slice(startIndex, startIndex + query.pageSize);

            return ok(res, {
                items,
                pagination: {
                    page: query.page,
                    pageSize: query.pageSize,
                    totalItems,
                    totalPages,
                },
                offlineShardIds: [...outcome.offlineShardIds, ...outcome.failedShardIds].sort((left, right) => left - right),
            });
        }
        catch (error) {
            this.log.error('Failed to list servers', error);
            return problem(res, {
                status: 503,
                title: 'Server list unavailable',
                detail: 'Failed to retrieve the guild list from the shards.',
                code: 'SERVER_LIST_UNAVAILABLE',
            });
        }
    }

    /**
     * GET /api/servers/:guildID
     * Returns a guild detail snapshot constrained by the current Discord intents.
     * Only the shard that owns the guild is asked.
     */
    async #detail(req: Request, res: Response): Promise<Response> {
        const params = validateParams(guildIdParamsSchema, req, res);
        if (!params) return res as unknown as Response;

        const guildID = params.guildID;
        const maxVolume = this.bot.config.bot.volume.max;

        try {
            const guild = await this.shardSupervisor.evalOn(
                this.shardSupervisor.shardOf(guildID),
                async (client, context) => {
                    try {
                        // Only use the local guild cache to avoid returning partial data.
                        // client.guilds.fetch() would succeed on any shard the bot is in,
                        // but returns a BaseGuild with empty channels.cache and no memberCount.
                        const guild = client.guilds.cache.get(context.guildID);
                        if (!guild) return null;

                        const player = client.lavashark.getPlayer(context.guildID);
                        const voiceChannel = player
                            ? client.channels.cache.get(player.voiceChannelId) as VoiceChannel | undefined
                            : undefined;

                        let textChannels = 0;
                        let voiceChannels = 0;
                        guild.channels.cache.forEach((channel) => {
                            if (channel.isVoiceBased()) {
                                voiceChannels += 1;
                            }

                            if (channel.isTextBased() && !channel.isVoiceBased()) {
                                textChannels += 1;
                            }
                        });

                        const currentTrack = player?.current
                            ? {
                                title: player.current.title,
                                author: player.current.author,
                                url: player.current.uri,
                                durationMs: player.current.duration.value,
                                // A live stream has no length, `durationMs` is meaningless for it
                                isStream: player.current.isStream,
                                sourceName: player.current.source,
                                identifier: player.current.identifier,
                            }
                            : null;

                        const voiceMembers = voiceChannel
                            ? Array.from(voiceChannel.members.values()).map((member) => ({
                                id: member.id,
                                username: member.user.username,
                                displayName: member.displayName,
                                avatarUrl: member.displayAvatarURL(),
                                isBot: member.user.bot,
                                isMuted: member.voice.mute,
                                isDeafened: member.voice.deaf,
                                isStreaming: member.voice.streaming,
                                hasVideo: member.voice.selfVideo,
                            }))
                            : [];

                        const repeatMode = ['off', 'track', 'queue'][player?.repeatMode ?? 0] ?? 'off';
                        const toChannelReference = (channel: { id: string; name: string } | null | undefined) =>
                            channel ? { id: channel.id, name: channel.name } : null;

                        return {
                            guild: {
                                id: guild.id,
                                name: guild.name,
                                iconUrl: guild.iconURL(),
                                memberCount: guild.memberCount,
                                ownerId: guild.ownerId,
                                preferredLocale: guild.preferredLocale,
                                createdAt: guild.createdAt.toISOString(),
                                shardId: client.shard?.ids[0] ?? -1,
                                features: guild.features,
                                counts: {
                                    roles: guild.roles.cache.size,
                                    channels: guild.channels.cache.size,
                                    textChannels,
                                    voiceChannels,
                                },
                                channels: {
                                    system: toChannelReference(guild.systemChannel),
                                    rules: toChannelReference(guild.rulesChannel),
                                    publicUpdates: toChannelReference(guild.publicUpdatesChannel),
                                    afk: toChannelReference(guild.afkChannel),
                                },
                            },
                            botMember: {
                                joinedAt: guild.members.me?.joinedAt?.toISOString() ?? null,
                                nickname: guild.members.me?.nickname ?? null,
                            },
                            playback: {
                                active: Boolean(player && currentTrack),
                                status: !player || !currentTrack ? 'idle' : (player.paused ? 'paused' : 'playing'),
                                endpoint: player?.voiceState.event?.endpoint ?? null,
                                volume: {
                                    current: player ? player.volume : null,
                                    max: context.maxVolume,
                                },
                                repeatMode,
                                currentTrack,
                            },
                            voiceChannel: voiceChannel
                                ? {
                                    id: voiceChannel.id,
                                    name: voiceChannel.name,
                                    memberCount: voiceMembers.length,
                                    members: voiceMembers,
                                }
                                : null,
                            capabilities: {
                                voiceMemberSnapshot: true,
                                messageContent: true,
                            },
                        };
                    }
                    catch (_) {
                        return null;
                    }
                },
                { guildID, maxVolume }
            );

            if (!guild) {
                return problem(res, {
                    status: 404,
                    title: 'Server not found',
                    detail: 'The bot is not currently connected to the requested guild.',
                    code: 'GUILD_NOT_FOUND',
                });
            }

            return ok(res, guild);
        }
        catch (error) {
            if (error instanceof ShardOperationError && error.code === 'SHARD_OFFLINE') {
                return this.#shardOffline(res, guildID);
            }

            this.log.error('Failed to fetch the server', error);
            return problem(res, {
                status: 503,
                title: 'Server detail unavailable',
                detail: 'Failed to retrieve the requested guild detail snapshot.',
                code: 'SERVER_DETAIL_UNAVAILABLE',
            });
        }
    }

    /**
     * DELETE /api/servers/:guildID
     * Makes the bot leave the guild (and destroys the player if active).
     */
    async #leave(req: Request, res: Response): Promise<Response> {
        const params = validateParams(guildIdParamsSchema, req, res);
        if (!params) return res as unknown as Response;

        const guildID = params.guildID;

        try {
            const left = await this.shardSupervisor.evalOn(
                this.shardSupervisor.shardOf(guildID),
                async (client, context) => {
                    const guild = client.guilds.cache.get(context.guildID);
                    if (!guild) return false;

                    try {
                        const player = client.lavashark.getPlayer(context.guildID);
                        if (player) player.destroy();
                        await guild.leave();
                        return true;
                    }
                    catch (_) {
                        return false;
                    }
                },
                { guildID }
            );

            if (left) {
                return noContent(res);
            }

            return problem(res, {
                status: 404,
                title: 'Server not found',
                detail: 'The bot is not currently connected to the requested guild.',
                code: 'GUILD_NOT_FOUND',
            });
        }
        catch (error) {
            if (error instanceof ShardOperationError && error.code === 'SHARD_OFFLINE') {
                return this.#shardOffline(res, guildID);
            }

            this.log.error('Failed to leave the server', error);
            return problem(res, {
                status: 500,
                title: 'Failed to leave server',
                detail: 'The bot could not leave the requested guild.',
                code: 'LEAVE_SERVER_FAILED',
            });
        }
    }

    /**
     * The shard that owns the guild is not running, so nothing is known about the guild right now
     */
    #shardOffline(res: Response, guildID: string): Response {
        return problem(res, {
            status: 503,
            title: 'Shard offline',
            detail: `The shard that owns guild ${guildID} (shard ${this.shardSupervisor.shardOf(guildID)}) is not running.`,
            code: 'SHARD_OFFLINE',
        });
    }
}
