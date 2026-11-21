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
 * A track that could not be resolved when it was to be played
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
        // LavaShark names its current track for an exception of Lavalink, which is not
        // always the one that failed: those are handled by `RawEvent`
        if (track instanceof Track) return;

        const outcome = TrackFailureGuard.record(player, 'resolve');
        if (!outcome) return;

        // An error thrown while resolving has a message only
        const { message } = exception as { message?: string };

        await TrackFailureGuard.report(bot, client, player, track, {
            kind: 'resolve',
            severity: null,
            message: message ?? ''
        }, outcome);
    }
}
