import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ButtonInteraction,
    Collection,
    ComponentType,
} from 'discord.js';
import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';
import { embeds } from '../embeds/index.js';
import { VolumeButtonId } from '../@types/index.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


export class VolumeCommand extends BaseCommand {
    public getMetadata(bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'volume',
            aliases: ['v'],
            description: i18next.t('commands:CONFIG_VOLUME_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_VOLUME_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: true,
            options: [
                {
                    name: 'volume',
                    description: bot.i18n.t('commands:CONFIG_VOLUME_OPTION_DESCRIPTION', { maxVolume: bot.config.bot.volume.max, lng }),
                    type: 4,
                    required: false,
                    min_value: 1,
                    max_value: bot.config.bot.volume.max
                }
            ]
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const player = client.lavashark.getPlayer(context.guildId);

        if (!player || !player.playing) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_NO_PLAYING'));
            return;
        }

        const maxVolume = bot.config.bot.volume.max;
        const volumeInput = context.isMessage()
            ? (context.args[0] ? parseInt(context.args[0], 10) : null)
            : context.getIntegerOption('volume');

        // Show volume buttons when no argument is provided
        if (volumeInput === null || (context.isMessage() && !context.args[0])) {
            await this.#showVolumeButtons(bot, client, context, player, maxVolume);
            return;
        }

        // Direct volume setting
        await this.#setVolume(bot, client, context, player, volumeInput, maxVolume);
    }

    /**
     * Show interactive volume selection buttons
     * @private
     */
    async #showVolumeButtons(bot: Bot, client: Client, context: CommandContext, player: Player, maxVolume: number): Promise<void> {
        const currentVolume = player.volume;

        const volume25Button = new ButtonBuilder()
            .setCustomId(VolumeButtonId.Volume25)
            .setLabel('25%')
            .setStyle(currentVolume === 25 ? ButtonStyle.Success : ButtonStyle.Secondary);

        const volume50Button = new ButtonBuilder()
            .setCustomId(VolumeButtonId.Volume50)
            .setLabel('50%')
            .setStyle(currentVolume === 50 ? ButtonStyle.Success : ButtonStyle.Secondary);

        const volume75Button = new ButtonBuilder()
            .setCustomId(VolumeButtonId.Volume75)
            .setLabel('75%')
            .setStyle(currentVolume === 75 ? ButtonStyle.Success : ButtonStyle.Secondary);

        const volume100Button = new ButtonBuilder()
            .setCustomId(VolumeButtonId.Volume100)
            .setLabel('100%')
            .setStyle(currentVolume === 100 ? ButtonStyle.Success : ButtonStyle.Secondary);

        const row = new ActionRowBuilder<ButtonBuilder>()
            .addComponents(volume25Button, volume50Button, volume75Button, volume100Button);

        const msg = await context.reply({
            embeds: [embeds.textMsg(bot, context.t('commands:MESSAGE_VOLUME_SELECT', { volume: currentVolume }))],
            components: [row]
        });

        const collector = msg.createMessageComponentCollector({
            componentType: ComponentType.Button,
            time: 20000, // 20s
            filter: i => i.user.id === context.user.id
        });

        collector.on('collect', async (i: ButtonInteraction) => {
            // Map customId to volume value
            const volumeMap: Record<string, number> = {
                [VolumeButtonId.Volume25]: 25,
                [VolumeButtonId.Volume50]: 50,
                [VolumeButtonId.Volume75]: 75,
                [VolumeButtonId.Volume100]: 100,
            };

            const newVolume = volumeMap[i.customId];
            if (!newVolume) return;

            if (player.volume === newVolume) {
                await i.update({
                    embeds: [embeds.textWarningMsg(bot, context.t('commands:MESSAGE_VOLUME_SAME'))],
                    components: []
                });
                return collector.stop();
            }

            if (newVolume > maxVolume) {
                await i.update({
                    embeds: [embeds.textErrorMsg(bot, context.t('commands:MESSAGE_VOLUME_ARGS_ERROR_2', { maxVolume }))],
                    components: []
                });
                return collector.stop();
            }

            player.setting.volume = newVolume;
            await player.setVolume(newVolume);

            if (player.current) await client.dashboard.update(player, player.current);

            await i.update({
                embeds: [embeds.textSuccessMsg(bot, context.t('commands:MESSAGE_VOLUME_SUCCESS', { volume: newVolume, maxVolume }))],
                components: []
            });

            return collector.stop();
        });

        collector.on('end', async (collected: Collection<string, ButtonInteraction>, reason: string) => {
            if (reason === 'time' && collected.size === 0) {
                await msg.edit({
                    embeds: [embeds.textErrorMsg(bot, context.t('commands:ERROR_TIME_EXPIRED'))],
                    components: []
                })
                    .catch(() => bot.logger.child('Command').warn('Failed to edit a deleted message'));
            }
        });
    }

    /**
     * Set volume directly
     * @private
     */
    async #setVolume(bot: Bot, client: Client, context: CommandContext, player: Player, vol: number, maxVolume: number): Promise<void> {
        if (context.isMessage()) {
            await context.react('👍');
        }

        if (!vol) {
            await context.replyError(bot, context.t('commands:MESSAGE_VOLUME_ARGS_ERROR', { volume: player.volume, maxVolume }));
            return;
        }

        if (player.volume === vol) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_VOLUME_SAME'));
            return;
        }

        if (vol < 0 || vol > maxVolume) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_VOLUME_ARGS_ERROR_2', { maxVolume }));
            return;
        }

        player.setting.volume = vol;
        await player.setVolume(vol);

        if (player.current) await client.dashboard.update(player, player.current);

        await context.replySuccess(bot, context.t('commands:MESSAGE_VOLUME_SUCCESS', { volume: vol, maxVolume }));
    }
}
