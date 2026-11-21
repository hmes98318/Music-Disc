import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { TrackFailureGuard } from '../../lib/TrackFailureGuard.js';

import type { Client } from 'discord.js';
import type { Player, Track } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * TrackStuck event handler
 * A track that stopped sending audio; LavaShark leaves it playing
 */
export class TrackStuckEvent extends BaseLavaSharkEvent<'trackStuck'> {
    public getEventName(): 'trackStuck' {
        return 'trackStuck';
    }

    public async execute(bot: Bot, client: Client, player: Player, track: Track, thresholdMs: number): Promise<void> {
        const outcome = TrackFailureGuard.record(player, 'stuck');
        if (!outcome) return;

        await Promise.all([
            player.skip(),
            TrackFailureGuard.report(bot, client, player, track, {
                kind: 'stuck',
                severity: null,
                message: `No audio for ${thresholdMs} ms`
            }, outcome)
        ]);
    }
}
