import { RepeatMode } from 'lavashark';

import { embeds } from '../../embeds/index.js';
import { PlayerSession } from '../../lib/PlayerSession.js';
import { QueueLimitManager } from '../../lib/QueueLimitManager.js';
import { isUserInBlacklist } from '../../utils/functions/isUserInBlacklist.js';
import { isRadioTrack } from '../../utils/functions/isRadioTrack.js';
import { sleep } from '../../utils/functions/lavasharkRequest.js';
import { resolveStoredTracks } from '../../utils/functions/trackResolver.js';
import { BasePlaylistSubcommand } from './BasePlaylistSubcommand.js';

import type { GuildMember, VoiceBasedChannel } from 'discord.js';
import type { Player } from 'lavashark';
import type { Playlist } from '../../lib/PlaylistManager.js';
import type {
    PlaylistSubcommandContext,
    PlaylistSubcommandName,
} from './BasePlaylistSubcommand.js';


interface PlaylistLoadResult {
    added: number;
    skipped: number;
}

type PlayerRequester = Parameters<Player['addTracks']>[1];
/**
 * Load a stored playlist into the guild player and start playback
 */
export class PlayPlaylistSubcommand extends BasePlaylistSubcommand {
    public readonly name: PlaylistSubcommandName = 'play';

    /**
     * Validate the playlist and begin the playback workflow
     */
    public async execute(context: PlaylistSubcommandContext): Promise<void> {
        const name = this.getPlaylistName(context.command);
        if (!name) {
            await context.command.replyEphemeralError(
                context.bot,
                context.command.t('commands:ERROR_PLAYLIST_NAME_REQUIRED'),
            );
            return;
        }

        const playlist = context.playlistManager.getPlaylist(
            context.command.guild!.id,
            name,
        );
        if (!playlist?.tracks?.length) {
            await context.command.replyEphemeralError(
                context.bot,
                context.command.t('commands:ERROR_PLAYLIST_NOT_FOUND', { name }),
            );
            return;
        }

        if (playlist.isM3u) {
            await context.command.replyEphemeralError(
                context.bot,
                context.command.t('commands:ERROR_PLAYLIST_M3U_CANNOT_PLAY_ALL'),
            );
            return;
        }

        await this.play(context, playlist);
    }

    /**
     * Coordinate player initialization, track loading, and queue persistence
     */
    private async play(
        context: PlaylistSubcommandContext,
        playlist: Playlist,
    ): Promise<void> {
        const voiceChannel = await this.getVoiceChannel(context);
        const member = context.command.member;
        if (!voiceChannel || !member) return;

        const player = await PlayerSession.ensure(
            context.bot,
            context.client,
            context.command,
            voiceChannel,
        );
        if (!player) return;

        // A radio session is replaced by the playlist: drop its queued tracks
        // so the playlist content plays next instead of the radio station
        const isRadioPlaying = isRadioTrack(player.current);
        if (isRadioPlaying) {
            player.queue.tracks = [];
        }

        const tracks = playlist.tracks ?? [];
        // Reuse one progress message for the final load result
        const progressMessage = await context.command.reply({
            embeds: [embeds.playlistLoadProgress(
                context.bot,
                playlist.name,
                tracks.length,
                context.command.language,
            )],
        });
        const result = await this.loadTracks(context, player, playlist, member);

        if (result.added > 0) {
            await this.startPlayback(context, player, isRadioPlaying);
            if (context.bot.config.queuePersistence.enabled &&
                context.client.queuePersistence) {
                await context.client.queuePersistence.saveQueue(player);
            }
        }

        await progressMessage.edit({
            embeds: [embeds.playlistLoadResult(
                context.bot,
                playlist.name,
                result.added,
                result.skipped,
                context.command.language,
            )],
        });
    }

    /**
     * Validate voice channel restrictions and blacklist membership
     */
    private async getVoiceChannel(
        context: PlaylistSubcommandContext,
    ): Promise<VoiceBasedChannel | null> {
        const { bot, client, command } = context;
        const voiceChannel = command.member?.voice.channel;
        if (!voiceChannel) {
            await command.replyEphemeralError(
                bot,
                command.t('events:ERROR_NOT_IN_VOICE_CHANNEL'),
            );
            return null;
        }

        // Enforce the configured voice channel when one is specified
        if (bot.config.bot.specifyVoiceChannel &&
            voiceChannel.id !== bot.config.bot.specifyVoiceChannel) {
            await command.replyEphemeralError(
                bot,
                command.t('events:ERRPR_NOT_IN_SPECIFIC_VOICE_CHANNEL', {
                    channelId: bot.config.bot.specifyVoiceChannel,
                }),
            );
            return null;
        }

        // Prevent controlling a player from a different voice channel
        const guild = await client.guilds.fetch(command.guild!.id);
        const botVoiceChannelId = guild.members.me?.voice.channelId;
        if (botVoiceChannelId && voiceChannel.id !== botVoiceChannelId) {
            await command.replyEphemeralError(
                bot,
                command.t('events:ERROR_NOT_IN_SAME_VOICE_CHANNEL'),
            );
            return null;
        }

        const blockedUsers = isUserInBlacklist(
            voiceChannel,
            bot.config.blacklist,
            bot.blacklistManager,
        );
        if (blockedUsers.length > 0) {
            await command.reply({
                embeds: [embeds.blacklist(bot, blockedUsers, command.language)],
            });
            return null;
        }

        return voiceChannel;
    }

    /**
     * Resolve and enqueue tracks while respecting queue limits
     */
    private async loadTracks(
        context: PlaylistSubcommandContext,
        player: Player,
        playlist: Playlist,
        member: GuildMember,
    ): Promise<PlaylistLoadResult> {
        const { availableSlots } = QueueLimitManager.canAddSongs(
            context.bot,
            player,
            context.command.user.id,
            member,
            0,
        );

        const { resolved, unresolved, skipped } = await resolveStoredTracks(
            context.client.lavashark,
            playlist.tracks ?? [],
            { limit: availableSlots },
        );
        const resolvedTracks = resolved.map(({ track }) => track);

        // Recheck immediately before the synchronous add in case another
        // command changed the queue while remote tracks were being resolved.
        const finalAvailableSlots = QueueLimitManager.canAddSongs(
            context.bot,
            player,
            context.command.user.id,
            member,
            0,
        ).availableSlots;
        const finalTracks = resolvedTracks.slice(0, finalAvailableSlots);

        if (finalTracks.length > 0) {
            const requester = context.command.user as unknown as PlayerRequester;
            player.addTracks(finalTracks, requester);
        }

        return {
            added: finalTracks.length,
            skipped: unresolved + skipped + (resolvedTracks.length - finalTracks.length),
        };
    }

    /**
     * Start an idle player or refresh the dashboard for an active player
     */
    private async startPlayback(
        context: PlaylistSubcommandContext,
        player: Player,
        stopRadio = false,
    ): Promise<void> {
        if (!player.playing) {
            await player.setVolume(PlayerSession.getVolume(context.bot, player));

            // Retry playback a few times so a transient rate limit (HTTP 429)
            // does not destroy the player right after loading a playlist
            const PLAY_RETRY_ATTEMPTS = 3;
            const PLAY_RETRY_DELAY_MS = 2000;
            for (let attempt = 0; attempt < PLAY_RETRY_ATTEMPTS; attempt++) {
                try {
                    await player.play();
                    return;
                } catch (error) {
                    if (attempt < PLAY_RETRY_ATTEMPTS - 1) {
                        context.bot.logger.log(
                            context.bot.shardId,
                            `[PlaylistCommand] Error playing track (attempt ${attempt + 1}/${PLAY_RETRY_ATTEMPTS}): ${error}`,
                        );
                        await sleep(PLAY_RETRY_DELAY_MS);
                        continue;
                    }
                    context.bot.logger.error(
                        context.bot.shardId,
                        `[PlaylistCommand] Error playing track: ${error}`,
                    );
                    await player.destroy();
                }
            }
            return;
        }

        // Stop the active radio and let the playlist take over: any repeat
        // would otherwise keep the radio track in the queue or replay it
        if (stopRadio) {
            if (player.repeatMode !== RepeatMode.OFF) {
                player.setRepeatMode(RepeatMode.OFF);
            }
            await player.skip();
        }

        if (player.current) {
            await context.client.dashboard.update(player, player.current);
        }
    }
}
