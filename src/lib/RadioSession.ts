import { RepeatMode, Track } from 'lavashark';

import { PlayerSession } from './PlayerSession.js';
import { PlaylistSession } from './PlaylistSession.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../@types/index.js';


type QueueTrack = Player['queue']['tracks'][number];

/**
 * Rules for a radio station playing on a guild player.
 *
 * A radio request is ephemeral: it takes over playback immediately, never
 * stays queued behind other tracks, and is not saved with the queue. The
 * `isRadio` flag on the track is set and read only here.
 */
export class RadioSession {
    /**
     * Check whether a queue track is a radio station
     */
    public static isRadioTrack(track: QueueTrack | null | undefined): track is Track & { isRadio: true } {
        return track instanceof Track && track.isRadio === true;
    }

    /**
     * Check whether the player is currently playing a radio station
     */
    public static isActive(player: Player): boolean {
        return RadioSession.isRadioTrack(player.current);
    }

    /**
     * Drop radio stations from the queue, for example the copy that
     * `prioritizePlay` re-adds behind a track that took over from the radio
     */
    public static removeQueued(player: Player): void {
        player.queue.tracks = player.queue.tracks.filter((track) => !RadioSession.isRadioTrack(track));
    }

    /**
     * Play a station, replacing any radio station that is already queued.
     * A track that is currently playing is skipped.
     *
     * @param bot - Bot instance
     * @param client - Discord client
     * @param player - Player that is connected to the voice channel
     * @param track - Resolved station stream
     * @param volume - Volume to start with when the player is idle
     */
    public static async start(bot: Bot, client: Client, player: Player, track: Track, volume: number): Promise<void> {
        const isAlreadyPlaying = player.playing;

        // The station takes over: the rest of a loading playlist must not queue behind it
        PlaylistSession.cancel(player);
        RadioSession.removeQueued(player);
        track.isRadio = true;
        player.queue.tracks.unshift(track);

        if (isAlreadyPlaying) {
            await RadioSession.skipCurrent(player);
            return;
        }

        await player.setVolume(volume);
        await player.play().catch(async (error) => {
            bot.logger.error(bot.shardId, `Error playing radio: ${error}`);
            return PlayerSession.destroy(bot, client, player);
        });
    }

    /**
     * Skip the radio station when one is playing, so whatever is queued plays next.
     * Does nothing otherwise.
     *
     * @returns Whether a radio station was stopped
     */
    public static async stop(player: Player): Promise<boolean> {
        if (!RadioSession.isActive(player)) return false;

        await RadioSession.skipCurrent(player);
        return true;
    }

    /**
     * Skip the current track with repeat off, which would otherwise keep it in the queue
     */
    private static async skipCurrent(player: Player): Promise<void> {
        if (player.repeatMode !== RepeatMode.OFF) {
            player.setRepeatMode(RepeatMode.OFF);
        }

        await player.skip();
    }
}
