import { Track } from 'lavashark';

import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { TrackFailureGuard } from '../../lib/TrackFailureGuard.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { LavaSharkEvents } from 'lavashark/typings/src/@types/LavaShark.types.js';
import type { Bot } from '../../@types/index.js';


type TrackExceptionArguments = Parameters<LavaSharkEvents['trackException']>;

/**
 * TrackException event handler
 * A track Lavalink raised an exception for or refused to play, or one that could not
 * be resolved when it was to be played. LavaShark moves on by itself and does not
 * play it again.
 */
export class TrackExceptionEvent extends BaseLavaSharkEvent<'trackException'> {
    public getEventName(): 'trackException' {
        return 'trackException';
    }

    public async execute(
        bot: Bot,
        client: Client,
        player: Player,
        track: TrackExceptionArguments[1],
        exception: TrackExceptionArguments[2],
    ): Promise<void> {
        const { message, cause, severity } = exception;

        if (!(track instanceof Track)) {
            const outcome = TrackFailureGuard.recordUnresolved(player);

            await TrackFailureGuard.report(bot, client, player, track, {
                kind: 'resolve',
                severity: null,
                message: message ?? ''
            }, outcome);
            return;
        }

        const recorded = TrackFailureGuard.recordException(player, track);
        if (!recorded) return;

        const { outcome, ended } = recorded;

        if (ended && client.lastPlayedTracks.get(player.guildId) === ended.track) {
            if (ended.lastPlayed) {
                client.lastPlayedTracks.set(player.guildId, ended.lastPlayed);
            } else {
                client.lastPlayedTracks.delete(player.guildId);
            }
        }

        // The exception came after the end of the track, and the next one is under way
        const stop = outcome === 'aborted' && player.current && player.current !== track
            ? player.stop()
            : undefined;

        await Promise.all([
            stop,
            TrackFailureGuard.report(bot, client, player, track, {
                kind: 'exception',
                severity,
                message: [message, cause].filter(Boolean).join(': ')
            }, outcome)
        ]);
    }
}
