import { embeds } from '../../embeds/index.js';
import { PlayerSession } from '../../lib/PlayerSession.js';
import { PlaylistSession } from '../../lib/PlaylistSession.js';
import { QueueLimitManager } from '../../lib/QueueLimitManager.js';
import { RadioSession } from '../../lib/RadioSession.js';
import { sleep } from '../../utils/functions/lavasharkRequest.js';
import { resolveStoredTracks } from '../../utils/functions/trackResolver.js';
import { BasePlaylistSubcommand } from './BasePlaylistSubcommand.js';

import type { GuildMember } from 'discord.js';
import type { Player } from 'lavashark';
import type { Playlist } from '../../lib/PlaylistManager.js';
import type { Bot } from '../../@types/index.js';
import type {
    PlaylistSubcommandContext,
    PlaylistSubcommandName,
} from './BasePlaylistSubcommand.js';


type PlayerRequester = Parameters<Player['addTracks']>[1];

const PLAY_RETRY_ATTEMPTS = 3;
const PLAY_RETRY_DELAY_MS = 2000;

/**
 * Load a stored playlist into the guild player and start playback.
 * Playback starts with the first track that resolves; the rest is queued in
 * the background while it plays.
 */
export class PlayPlaylistSubcommand extends BasePlaylistSubcommand {
    public readonly name: PlaylistSubcommandName = 'play';
    public override readonly requiresVoiceChannel = true;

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

        await this.play(context, playlist);
    }

    /**
     * Coordinate player initialization, track loading, and queue persistence
     */
    private async play(
        context: PlaylistSubcommandContext,
        playlist: Playlist,
    ): Promise<void> {
        const voiceChannel = context.command.member?.voice.channel;
        const member = context.command.member;
        if (!voiceChannel || !member) return;

        const player = await PlayerSession.ensure(
            context.bot,
            context.client,
            context.command,
            voiceChannel,
        );
        if (!player) return;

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

        const load = PlaylistSession.begin(player);
        const added = await this.loadTracks(context, player, playlist, member, load.signal);
        PlaylistSession.end(player, load);

        if (added === null) {
            // The error reply of a slash command replaced the progress message,
            // while a text command still shows both
            if (context.command.isMessage()) {
                await progressMessage.delete().catch((error) => {
                    context.bot.logger.child('Playlist').error('Failed to delete the load progress', error);
                });
            }
            return;
        }

        // A cancelled load means the session was stopped or taken over: it has
        // nothing left to save or release
        if (!load.signal.aborted) {
            if (added > 0 &&
                context.bot.config.queuePersistence.enabled &&
                context.client.queuePersistence) {
                await context.client.queuePersistence.saveQueue(player);
            }
            // Nothing is left when no track resolved, or none matched once it was to be played
            await PlayerSession.releaseIfIdle(context.bot, context.client, player);
        }

        await progressMessage.edit({
            embeds: [embeds.playlistLoadResult(
                context.bot,
                playlist.name,
                added,
                tracks.length - added,
                context.command.language,
            )],
        }).catch((error) => {
            context.bot.logger.child('Playlist').error('Failed to update the load result', error);
        });
    }

    /**
     * Resolve the stored tracks in order and queue each one as soon as it is ready,
     * respecting queue limits. The first queued track starts the playback.
     *
     * @returns The number of tracks that were queued, or `null` when playback
     * could not start and the request was told why
     */
    private async loadTracks(
        context: PlaylistSubcommandContext,
        player: Player,
        playlist: Playlist,
        member: GuildMember,
        signal: AbortSignal,
    ): Promise<number | null> {
        const { bot, client } = context;
        const requester = context.command.user as unknown as PlayerRequester;
        const userId = context.command.user.id;

        const { availableSlots } = QueueLimitManager.canAddSongs(bot, player, userId, member, 0);
        let added = 0;
        let isPlaybackFailed = false;

        const entries = (playlist.tracks ?? []).map((track) => ({
            ...track,
            durationMs: track.duration,
        }));

        try {
            await resolveStoredTracks(
                client.lavashark,
                entries,
                {
                    limit: availableSlots,
                    signal,
                    onResolved: async ({ track }) => {
                        // Other commands may have filled the queue while the lookups ran
                        if (QueueLimitManager.canAddSongs(bot, player, userId, member, 0).availableSlots <= 0) {
                            return;
                        }

                        if (added === 0) {
                            // The first track goes through addTracks so a player that is
                            // already playing announces the playlist once
                            player.addTracks([track], requester);
                        } else {
                            // The trackAdd event would announce every one of the
                            // remaining tracks in the channel, so they are queued silently
                            track.setRequester(requester);
                            player.queue.add(track);
                        }
                        added++;

                        // The queue may have run dry while the lookups were still going
                        if (added === 1 || (!player.playing && !player.current)) {
                            // Destroying the player also cancels the rest of the load
                            isPlaybackFailed = !await this.startPlayback(context, player);
                        }
                    },
                },
            );
        } catch (error) {
            bot.logger.child('Playlist').error('Failed to load the playlist', error, { playlist: playlist.name });
        }

        return isPlaybackFailed ? null : added;
    }

    /**
     * Start an idle player or refresh the dashboard for an active player
     *
     * @returns `false` after replying that playback did not start
     */
    private async startPlayback(
        context: PlaylistSubcommandContext,
        player: Player,
    ): Promise<boolean> {
        if (!player.playing) {
            return PlayerSession.startPlayback(
                context.bot, context.client, context.command, player,
                () => this.playWithRetry(context.bot, player),
            );
        }

        // A playing radio station gives way to the playlist
        await RadioSession.stop(player);

        if (player.current) {
            await context.client.dashboard.update(player, player.current);
        }
        return true;
    }

    /**
     * Play the next track, retrying a few times so a transient rate limit (HTTP 429)
     * does not destroy the player right after loading a playlist
     *
     * @throws The error of the last attempt
     */
    private async playWithRetry(bot: Bot, player: Player): Promise<void> {
        for (let attempt = 1; ; attempt++) {
            try {
                await player.play();
                return;
            } catch (error) {
                if (attempt === PLAY_RETRY_ATTEMPTS) throw error;

                bot.logger.child('Playlist').warn('Failed to play the track, trying again', {
                    attempt: `${attempt}/${PLAY_RETRY_ATTEMPTS}`,
                    reason: String(error)
                });
                await sleep(PLAY_RETRY_DELAY_MS);
            }
        }
    }
}
