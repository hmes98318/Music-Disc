import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';

import type { Client } from 'discord.js';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


export class ResumeCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'resume',
            aliases: [],
            description: i18next.t('commands:CONFIG_RESUME_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_RESUME_USAGE', { lng }),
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

        if (!player.paused) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_RESUME_MUSIC_RESUMED'));
            return;
        }

        const SUCCESS = await player.resume();

        if (context.isMessage()) {
            await context.react(SUCCESS ? '▶️' : '❌');
        }
        else {
            if (SUCCESS) {
                await context.replySuccess(bot, context.t('commands:MESSAGE_RESUME_SUCCESS'));
            }
            else {
                await context.replyError(bot, context.t('commands:MESSAGE_RESUME_FAIL'));
            }
        }
    }
}
