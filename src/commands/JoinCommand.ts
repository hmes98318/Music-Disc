import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';
import { setIdleVoiceStatus } from '../utils/functions/setVoiceStatus.js';
import { PlayerSession } from '../lib/PlayerSession.js';

import type { Client } from 'discord.js';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


export class JoinCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'join',
            aliases: ['j', 'connect'],
            description: i18next.t('commands:CONFIG_JOIN_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_JOIN_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: false,
            options: []
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        // Get voice channel
        const voiceChannelId = context.isMessage()
            ? context.getMessage().member!.voice.channelId
            : context.getInteraction().guild!.members.cache.get(context.user.id)?.voice.channelId;

        // Create player
        const player = client.lavashark.createPlayer({
            guildId: String(context.guild?.id),
            voiceChannelId: String(voiceChannelId),
            textChannelId: String(context.channel!.id),
            selfDeaf: true
        });

        if (!player.setting) {
            player.setting = {
                queuePage: null,
                volume: null,
                fairQueueRotation: []
            };
        }

        const curVolume = PlayerSession.getVolume(bot, player);
        // The bot was asked to be here, even if it was about to leave
        PlayerSession.cancelAutoLeave(player);

        try {
            // Connect to voice channel
            await player.connect();

            player.metadata = context.isMessage() ? context.getMessage() : context.getInteraction();
            await player.setVolume(curVolume);

            // Set idle voice status
            if (player.voiceChannelId) {
                await setIdleVoiceStatus(bot, client, player.voiceChannelId);
            }
        } catch (error) {
            bot.logger.child('Command').error('Failed to join the voice channel', error);
            await context.replyEphemeralError(bot, context.t('commands:ERROR_PLAY_JOIN_CHANNEL'));
            await PlayerSession.destroy(bot, client, player);
            return;
        }

        try {
            // Initialize dashboard
            if (!player.dashboardMsg) {
                if (context.isMessage()) {
                    await client.dashboard.initialize(context.getMessage(), player);
                }
                else {
                    await client.dashboard.initialize(context.getInteraction(), player);
                }
            }
        } catch (error) {
            await client.dashboard.destroy(player);
        }

        if (context.isMessage()) {
            await context.react('👍');
        }
        else {
            await context.replySuccess(bot, context.t('commands:MESSAGE_JOIN_SUCCESS'));
        }
    }
}
