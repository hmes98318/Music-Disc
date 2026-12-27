import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { PlayerSession } from '../../lib/PlayerSession.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * PlayerVoiceLeave event handler
 * Discord removed the bot from its voice channel: a member disconnected it or the
 * channel is gone. The session is over, so it is not restored after a restart either.
 */
export class PlayerVoiceLeaveEvent extends BaseLavaSharkEvent<'playerVoiceLeave'> {
    public getEventName(): 'playerVoiceLeave' {
        return 'playerVoiceLeave';
    }

    public async execute(bot: Bot, client: Client, player: Player): Promise<void> {
        bot.logger.child('Lavalink').info('Removed from the voice channel', { guildId: player.guildId });

        PlayerSession.forgetQueue(bot, client, player);
        await PlayerSession.destroy(bot, client, player);
    }
}
