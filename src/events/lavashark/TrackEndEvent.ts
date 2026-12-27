import { ChannelType } from 'discord.js';

import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { FairQueueManager } from '../../lib/FairQueueManager.js';
import { RadioSession } from '../../lib/RadioSession.js';
import { TrackFailureGuard } from '../../lib/TrackFailureGuard.js';

import type { Client } from 'discord.js';
import type { Player, Track } from 'lavashark';
import type { TrackEndReason } from 'lavashark/typings/src/@types/Node.types.js';
import type { Bot } from '../../@types/index.js';


/**
 * TrackEnd event handler
 * Handles fair queue rotation after a track ends
 */
export class TrackEndEvent extends BaseLavaSharkEvent<'trackEnd'> {
    public getEventName(): 'trackEnd' {
        return 'trackEnd';
    }

    public async execute(bot: Bot, client: Client, player: Player, track: Track, _reason: TrackEndReason): Promise<void> {
        const failed = TrackFailureGuard.ended(player, track, client.lastPlayedTracks.get(player.guildId));

        // Store last played track for /playlast command
        if (!failed && !RadioSession.isRadioTrack(track)) {
            client.lastPlayedTracks.set(player.guildId, track);
        }

        try {
            // Get voice channel
            const guild = client.guilds.cache.get(player.guildId);
            const voiceChannel = guild?.channels.cache.get(player.voiceChannelId || '');
            
            // Apply fair queue rotation if enabled (only for guild voice channels)
            if (voiceChannel && voiceChannel.type === ChannelType.GuildVoice) {
                FairQueueManager.reorderQueue(bot, player, voiceChannel);
            }
        } catch (error) {
            bot.logger.child('Lavalink').error('Failed to handle the end of a track', error);
        }

        // Last, the rotation above still needs the track that ended
        if (failed) {
            TrackFailureGuard.drop(player);
        }
    }
}
