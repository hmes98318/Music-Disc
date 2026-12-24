import { RepeatMode } from 'lavashark';

import { embeds } from '../embeds/index.js';
import { PlayerSession } from './PlayerSession.js';
import { PlaylistSession } from './PlaylistSession.js';

import type { Client } from 'discord.js';
import type { Player, Track } from 'lavashark';
import type { Bot, EndedTrack, TrackFailureDetail, TrackFailureState } from '../@types/index.js';


/** `skipped`: the playback goes on with the next track; `aborted`: too many failed in a row */
export type TrackFailureOutcome = 'skipped' | 'aborted';

/** The part of a track or an unresolved track a failure is reported with */
interface FailedTrack {
    title: string;
    uri: string;
    source: string;
}

/**
 * Counts the tracks of a player that fail in a row, tells the users about them and ends
 * the playback when there are too many. A track that ends without having failed starts
 * the count over. The `trackFailures` field of the player is set and read only here.
 */
export class TrackFailureGuard {
    /** Failures in a row that end the playback */
    public static readonly LIMIT = 3;

    private static readonly MESSAGE_LENGTH = 300;

    /**
     * The queue ended: the next one starts a new count
     */
    public static reset(player: Player): void {
        if (player.trackFailures) {
            player.trackFailures.count = 0;
        }
    }

    /**
     * A track started: it has not failed yet
     */
    public static started(player: Player): void {
        const state = player.trackFailures;
        if (!state) return;

        state.failed = null;
        state.ended = null;
    }

    /**
     * A track ended
     *
     * @param player - Player the track ended on
     * @param track - The track that ended
     * @param lastPlayed - The last played track before this one
     * @returns Whether it ended because it failed
     */
    public static ended(player: Player, track: Track, lastPlayed: Track | undefined): boolean {
        const state = TrackFailureGuard.stateOf(player);
        const failed = state.failed === track;
        state.ended = { track, failed, count: state.count, lastPlayed };

        if (!failed) {
            state.count = 0;
        }
        return failed;
    }

    /**
     * Keep a stuck track out of a repeating queue, as LavaShark does for one with an exception.
     * Call synchronously when it ended, before LavaShark adds `current` to the queue again.
     */
    public static drop(player: Player): void {
        if (player.repeatMode === RepeatMode.QUEUE) {
            player.current = null;
        }
    }

    /**
     * Count the failure of a track of the player and, when it is one too many, empty the queue.
     * Synchronous: LavaShark picks the next track right after reporting the failure.
     *
     * @returns `null` when this play of the track was counted already
     */
    public static record(player: Player, track: Track): TrackFailureOutcome | null {
        const state = TrackFailureGuard.stateOf(player);
        if (state.failed === track) return null;

        state.failed = track;

        return TrackFailureGuard.count(player, state);
    }

    /**
     * Count a track that could not be resolved when it was to be played. The player
     * never had it, so every report is its own failure.
     */
    public static recordUnresolved(player: Player): TrackFailureOutcome {
        return TrackFailureGuard.count(player, TrackFailureGuard.stateOf(player));
    }

    /**
     * Count an exception of a track: one Lavalink raised, or its refusal to play it.
     * Lavalink sometimes reports the end of a track first; LavaShark then has taken
     * that for a normal end and may be on the next one.
     *
     * @param player - Player of the exception
     * @param track - The track LavaShark names in the exception
     * @returns `null` when it was counted already; `ended` is set when the track had ended,
     * which then has to be taken back from the last played tracks
     */
    public static recordException(
        player: Player,
        track: Track,
    ): { outcome: TrackFailureOutcome; ended: EndedTrack | null } | null {
        const state = TrackFailureGuard.stateOf(player);
        const ended = state.ended?.track === track ? state.ended : null;
        const playing = player.current === track;

        if (!ended && playing) {
            const outcome = TrackFailureGuard.record(player, track);
            return outcome ? { outcome, ended: null } : null;
        }
        if (ended?.failed) return null;

        if (ended) {
            ended.failed = true;
            // Its end was taken for a success and started the count over
            state.count = ended.count;
        }
        if (playing) {
            state.failed = track;
            // LavaShark had chosen to repeat it before the exception arrived
            if (player.repeatMode === RepeatMode.TRACK) {
                player.setRepeatMode(RepeatMode.OFF);
            }
        }

        // The queue is over already, there is nothing left to count towards
        if (!player.current && player.queue.tracks.length === 0) {
            state.count = 0;
            return { outcome: 'skipped', ended };
        }
        return { outcome: TrackFailureGuard.count(player, state), ended };
    }

    private static stateOf(player: Player): TrackFailureState {
        return player.trackFailures ??= { count: 0, failed: null, ended: null };
    }

    private static count(player: Player, state: TrackFailureState): TrackFailureOutcome {
        state.count += 1;
        if (state.count < TrackFailureGuard.LIMIT) return 'skipped';

        state.count = 0;
        PlaylistSession.cancel(player);
        player.queue.clear();
        // The playback ends, and with it the repeating, as with `/stop`
        player.setRepeatMode(RepeatMode.OFF);
        return 'aborted';
    }

    /**
     * Log a recorded failure, report it to the controller and tell the users.
     * The queueEnd event cleans up when nothing is left to play.
     *
     * @param bot - Bot instance
     * @param client - Discord client
     * @param player - Player the track failed on
     * @param track - The failed track
     * @param detail - What went wrong
     * @param outcome - Result of recording it
     */
    public static async report(
        bot: Bot,
        client: Client,
        player: Player,
        track: FailedTrack,
        detail: TrackFailureDetail,
        outcome: TrackFailureOutcome,
    ): Promise<void> {
        const log = bot.logger.child('Player');
        const aborted = outcome === 'aborted';
        const message = detail.message.slice(0, TrackFailureGuard.MESSAGE_LENGTH);

        log.warn('Track failed', {
            guildId: player.guildId, title: track.title, uri: track.uri,
            kind: detail.kind, severity: detail.severity, reason: message
        });
        if (aborted) {
            log.error('Playback stopped, too many tracks failed in a row', undefined, {
                guildId: player.guildId, limit: TrackFailureGuard.LIMIT
            });
        }

        client.shardReporter?.reportTrackFailure({
            ...detail,
            message,
            at: new Date().toISOString(),
            guildId: player.guildId,
            guildName: client.guilds.cache.get(player.guildId)?.name ?? player.guildId,
            title: track.title,
            uri: track.uri ?? '',
            source: track.source,
            aborted
        });

        const channel = PlayerSession.getNoticeChannel(client, player);
        if (channel) {
            const lng = bot.guildLanguageManager?.get(player.guildId);
            const text = aborted
                ? bot.i18n.t('events:MESSAGE_TRACK_FAILURES_ABORTED', { count: TrackFailureGuard.LIMIT, lng })
                : bot.i18n.t('events:MESSAGE_TRACK_FAILED', { title: track.title, lng });

            await channel.send({ embeds: [embeds.textErrorMsg(bot, text)] }).catch((error) => {
                log.error('Failed to tell the server about a failed track', error, { guildId: player.guildId });
            });
        }
    }
}
