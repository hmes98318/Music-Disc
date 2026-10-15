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
 * A station is not part of the queue: starting one drops the queue and whatever
 * is playing, and it only ever occupies `player.current`. Any request for the
 * queue takes over from it, and it is not saved with the queue. The `isRadio`
 * flag on the track is set and read only here.
 */
export class RadioSession {
    /**
     * Check whether a track is a radio station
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
     * Play a station in place of the current track and the whole queue.
     * The player is destroyed when the station cannot be started.
     *
     * @param bot - Bot instance
     * @param client - Discord client
     * @param player - Player that is connected to the voice channel
     * @param track - Resolved station stream
     * @param volume - Volume to start with when the player is idle
     * @throws When the node refuses to play the station
     */
    public static async start(bot: Bot, client: Client, player: Player, track: Track, volume: number): Promise<void> {
        const replaced = player.current;
        const wasPlaying = player.playing;
        const wasPaused = player.paused;

        // Nothing may queue itself behind the station, including the rest of a loading playlist
        PlaylistSession.cancel(player);
        player.queue.clear();
        player.setRepeatMode(RepeatMode.OFF);

        // The replaced song reports no end of its own, so `playlast` is told here
        if (replaced && !RadioSession.isRadioTrack(replaced)) {
            client.lastPlayedTracks.set(player.guildId, replaced);
        }

        track.isRadio = true;
        player.current = track;

        try {
            if (!wasPlaying) {
                await player.setVolume(volume);
            }
            await player.play();
            // The node keeps a paused player paused when its track is replaced
            if (wasPaused) {
                await player.resume();
            }
        } catch (error) {
            await PlayerSession.destroy(bot, client, player);
            throw error;
        }
    }

    /**
     * Skip the radio station when one is playing, so whatever is queued plays next.
     * Does nothing otherwise.
     *
     * @returns Whether a radio station was stopped
     */
    public static async stop(player: Player): Promise<boolean> {
        if (!RadioSession.isActive(player)) return false;

        // Repeating would put the station into the queue instead of ending it
        player.setRepeatMode(RepeatMode.OFF);
        await player.skip();

        return true;
    }
}
