import {
    ActionRowBuilder,
    ButtonInteraction,
    Collection,
    StringSelectMenuBuilder,
    ComponentType,
} from 'discord.js';
import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory, SelectButtonId } from '../@types/index.js';
import { embeds } from '../embeds/index.js';
import { filtersConfig } from '../utils/constants.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


const isFilterName = (name: string): name is keyof typeof filtersConfig => {
    return Object.hasOwn(filtersConfig, name);
};

export class FilterCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'filter',
            aliases: ['eq', 'equalizer'],
            description: i18next.t('commands:CONFIG_FILTER_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_FILTER_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: true,
            options: [
                {
                    name: 'filter',
                    description: i18next.t('commands:CONFIG_FILTER_OPTION_DESCRIPTION', { lng }),
                    type: 3,
                    required: true,
                    choices: [
                        ...(Object.keys(filtersConfig).map((effectName) => ({
                            name: effectName,
                            value: effectName
                        }))),
                        { name: 'clear', value: 'clear' }
                    ]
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

        // Get filter parameter
        const filterParam = context.isInteraction()
            ? context.getStringOption('filter')
            : context.args.join(' ');

        if (!filterParam) {
            // Show interactive filter selection (only for text commands)
            await this.#showFilterSelection(bot, client, context, player);
        }
        else {
            // Apply filter directly
            await this.#applyFilter(bot, client, context, player, filterParam.toLowerCase());
        }
    }

    /**
     * Show interactive filter selection menu
     * @private
     */
    async #showFilterSelection(
        bot: Bot,
        client: Client,
        context: CommandContext,
        player: Player
    ): Promise<void> {
        const select = new StringSelectMenuBuilder()
            .setCustomId(SelectButtonId.Filter)
            .setPlaceholder(context.t('commands:MESSAGE_FILTER_SELECT_MODE'))
            .setOptions([
                ...(Object.keys(filtersConfig).map((effectName) => ({
                    label: effectName,
                    value: effectName
                }))),
                { label: context.t('commands:LABEL_FILTER_CLEAR'), value: 'clear' }
            ]);

        const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
        const msg = await context.reply({
            embeds: [embeds.textMsg(bot, context.t('commands:MESSAGE_FILTER_SELECT_LIST'))],
            components: [row.toJSON()],
            allowedMentions: { repliedUser: false }
        });

        const collector = msg.createMessageComponentCollector({
            componentType: ComponentType.StringSelect,
            time: 20000, // 20s
            filter: i => i.user.id === context.user.id
        });

        collector.on('collect', async (i) => {
            if (i.customId !== SelectButtonId.Filter) return;

            const effectName = i.values[0];

            if (effectName !== 'clear' && !isFilterName(effectName)) {
                await context.reply({
                    embeds: [embeds.textErrorMsg(bot, context.t('commands:MESSAGE_FILTER_NOT_FOUND'))],
                    allowedMentions: { repliedUser: false }
                });
                collector.stop();
                return;
            }

            // Discord gives an interaction 3 seconds, the node may take longer
            await i.deferUpdate();

            try {
                await this.#setFilters(player, effectName);
            } catch (error) {
                // A collector runs after the command ended, so BaseCommand cannot report this
                bot.logger.child('Command').error('Command failed', error, { command: 'filter' });
                await msg.edit({
                    embeds: [embeds.textErrorMsg(bot, context.t('events:ERROR_COMMAND_EXECUTION'))],
                    components: [],
                    allowedMentions: { repliedUser: false }
                }).catch(() =>
                    bot.logger.child('Command').warn('Failed to edit a deleted message')
                );
                collector.stop();
                return;
            }

            if (context.isMessage()) {
                await context.react('👍');
            }

            await msg.edit({
                embeds: [embeds.filterMsg(bot, effectName, context.language)],
                components: [],
                allowedMentions: { repliedUser: false }
            }).catch(() =>
                bot.logger.child('Command').warn('Failed to edit a deleted message')
            );

            collector.stop();
        });

        collector.on('end', async (collected: Collection<string, ButtonInteraction>, reason: string) => {
            if (reason === 'time' && collected.size === 0) {
                await msg.edit({
                    embeds: [embeds.textErrorMsg(bot, context.t('commands:ERROR_TIME_EXPIRED'))],
                    components: [],
                    allowedMentions: { repliedUser: false }
                }).catch(() =>
                    bot.logger.child('Command').warn('Failed to edit a deleted message')
                );
            }
        });
    }

    /**
     * Apply filter directly
     * @private
     */
    async #applyFilter(
        bot: Bot,
        client: Client,
        context: CommandContext,
        player: Player,
        effectName: string
    ): Promise<void> {
        if (effectName !== 'clear' && !isFilterName(effectName)) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_FILTER_NOT_FOUND'));
            return;
        }

        await this.#setFilters(player, effectName);

        if (context.isMessage()) {
            await context.react('👍');
        }

        await context.reply({
            embeds: [embeds.filterMsg(bot, effectName, context.language)],
            components: [],
            allowedMentions: { repliedUser: false }
        }).catch(() =>
            bot.logger.child('Command').warn('Failed to edit a message')
        );
    }

    /**
     * Replace the filters of the player with a preset, or remove them all with `clear`
     * @throws {Error} If the node rejects the filters, for example one that is disabled in its config
     * @private
     */
    async #setFilters(player: Player, effectName: string): Promise<void> {
        if (effectName === 'clear') {
            await player.filters.clear();
        }
        else if (isFilterName(effectName)) {
            await player.filters.set(filtersConfig[effectName]);
        }
    }
}
