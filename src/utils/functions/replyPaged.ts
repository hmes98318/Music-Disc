import { ComponentType, MessageFlags } from 'discord.js';

import { PageButtonId } from '../../@types/index.js';
import { embeds } from '../../embeds/index.js';

import type { EmbedBuilder } from 'discord.js';
import type { CommandContext } from '../../commands/base/CommandContext.js';


const PAGINATION_TIMEOUT_MS = 120_000;

/**
 * Reply with the first page and let the command user flip through the rest with buttons.
 * The buttons are removed from reach once the collector expires.
 *
 * @param command - Command that is replying
 * @param totalPages - Number of pages, at least 1
 * @param render - Builds the embed of a one-based page
 */
export async function replyPaged(
    command: CommandContext,
    totalPages: number,
    render: (page: number) => EmbedBuilder,
): Promise<void> {
    let currentPage = 1;
    const message = await command.reply({
        embeds: [render(currentPage)],
        components: totalPages > 1
            ? [embeds.pageButtons(currentPage, totalPages)]
            : [],
    });
    if (totalPages <= 1) return;

    const collector = message.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: PAGINATION_TIMEOUT_MS,
    });

    collector.on('collect', async (interaction) => {
        // Restrict pagination controls to the command user
        if (interaction.user.id !== command.user.id) {
            await interaction.reply({
                content: command.t('commands:ERROR_ONLY_COMMAND_USER_PAGINATE'),
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        if (interaction.customId === PageButtonId.Previous) {
            currentPage = Math.max(1, currentPage - 1);
        } else if (interaction.customId === PageButtonId.Next) {
            currentPage = Math.min(totalPages, currentPage + 1);
        } else {
            return;
        }

        await interaction.update({
            embeds: [render(currentPage)],
            components: [embeds.pageButtons(currentPage, totalPages)],
        });
    });

    collector.on('end', async () => {
        // Keep the final page visible while disabling expired controls
        try {
            await message.edit({
                components: [embeds.pageButtons(currentPage, totalPages, true)],
            });
        } catch (error) {
            command.bot.logger.error(
                command.bot.shardId,
                `[replyPaged] Failed to disable pagination: ${error}`,
            );
        }
    });
}
