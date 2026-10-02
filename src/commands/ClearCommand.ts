import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';
import { PlaylistSession } from '../lib/PlaylistSession.js';
import { RadioSession } from '../lib/RadioSession.js';

import type { Client } from 'discord.js';
import type { CommandContext } from './base/CommandContext.js';
import type { Bot, CommandMetadata } from '../@types/index.js';


export class ClearCommand extends BaseCommand {
    public getMetadata(_bot: Bot, lng?: string): CommandMetadata {
        return {
            name: 'clear',
            aliases: ['cls'],
            description: i18next.t('commands:CONFIG_CLEAR_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_CLEAR_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: false,
            options: []
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const player = client.lavashark.getPlayer(context.guild!.id);

        if (!player || !player.playing) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_NO_PLAYING'));
            return;
        }

        PlaylistSession.cancel(player);
        player.queue.clear();
        const wasRadioPlaying = await RadioSession.stop(player);

        // Update persisted queue to reflect cleared queue
        if (bot.config.queuePersistence.enabled && client.queuePersistence) {
            await client.queuePersistence.saveQueue(player);
        }

        if (context.isMessage()) {
            await context.react('👍');
        }
        else {
            await context.replySuccess(bot, wasRadioPlaying
                ? context.t('commands:MESSAGE_CLEAR_RADIO_SUCCESS')
                : context.t('commands:MESSAGE_CLEAR_SUCCESS'));
        }
    }
}
