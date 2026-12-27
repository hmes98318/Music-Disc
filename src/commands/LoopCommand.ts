import i18next from 'i18next';
import { RepeatMode } from 'lavashark';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';

import type { Client } from 'discord.js';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


export class LoopCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'loop',
            aliases: ['lp'],
            description: i18next.t('commands:CONFIG_LOOP_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_LOOP_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: true,
            options: [
                {
                    name: 'mode',
                    description: i18next.t('commands:CONFIG_LOOP_OPTION_DESCRIPTION', { lng }),
                    type: 3,
                    required: true,
                    choices: [
                        {
                            name: i18next.t('commands:LOOP_CHOICE_OFF'),
                            value: 'off'
                        },
                        {
                            name: i18next.t('commands:LOOP_CHOICE_ONE'),
                            value: 'one'
                        },
                        {
                            name: i18next.t('commands:LOOP_CHOICE_ALL'),
                            value: 'all'
                        }
                    ]
                }
            ]
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const player = client.lavashark.getPlayer(context.guild!.id);
        const metadata = this.getMetadata(bot);

        if (!player || !player.playing) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_NO_PLAYING'));
            return;
        }

        // Get mode parameter
        const modeParam = context.isInteraction()
            ? context.getStringOption('mode')
            : context.args.join(' ');

        if (!modeParam) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_LOOP_COMMAND', {
                command: `${bot.config.bot.prefix}${metadata.usage}`
            }));
            return;
        }

        let mode: number;
        const methods = [
            context.t('commands:REPEAT_MODE_OFF'),
            context.t('commands:REPEAT_MODE_SINGLE'),
            context.t('commands:REPEAT_MODE_ALL')
        ];

        switch (modeParam.toLowerCase()) {
            case 'off': {
                mode = 0;
                player.setRepeatMode(RepeatMode.OFF);
                break;
            }
            case 'one':
            case 'single': {
                mode = 1;
                player.setRepeatMode(RepeatMode.TRACK);
                break;
            }
            case 'all':
            case 'queue': {
                mode = 2;
                player.setRepeatMode(RepeatMode.QUEUE);
                break;
            }
            default: {
                await context.replyEphemeralError(bot, context.t('commands:ERROR_LOOP_COMMAND', {
                    command: `${bot.config.bot.prefix}${metadata.usage}`
                }));
                return;
            }
        }

        if (context.isMessage()) {
            await context.react('👍');
        }

        await context.replySuccess(bot, context.t('commands:MESSAGE_LOOP_MODE', {
            mode: methods[mode]
        }));
    }
}
