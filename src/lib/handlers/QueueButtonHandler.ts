import { MessageFlags } from 'discord.js';
import { ButtonsBuilder } from '../builders/ButtonsBuilder.js';
import { embeds } from '../../embeds/index.js';
import { PermissionManager } from '../PermissionManager.js';
import { formatTrackDuration } from '../../utils/functions/formatTrackDuration.js';

import type { Client, ButtonInteraction, GuildMember } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * Handler for queue-related button interactions
 */
export class QueueButtonHandler {
    private static readonly QUEUE_PAGE_SIZE = 5;
    private static getLoopModeLabel(bot: Bot, repeatMode: number, lng?: string): string {
        const modes = [
            bot.i18n.t('commands:REPEAT_MODE_OFF', { lng }),
            bot.i18n.t('commands:REPEAT_MODE_SINGLE', { lng }),
            bot.i18n.t('commands:REPEAT_MODE_ALL', { lng })
        ];
        return modes[repeatMode] || modes[0];
    }

    /**
     * Handle queue previous page button
     */
    public static async handlePreviousPage(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction,
        player: Player
    ): Promise<void> {
        // Acknowledge first: editing the message can outlast the interaction deadline
        await interaction.deferUpdate();
        await this.showPage(bot, client, interaction, player, this.getShownPage(interaction, player) - 1);
    }

    /**
     * Handle queue next page button
     */
    public static async handleNextPage(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction,
        player: Player
    ): Promise<void> {
        await interaction.deferUpdate();
        await this.showPage(bot, client, interaction, player, this.getShownPage(interaction, player) + 1);
    }

    /**
     * Handle queue refresh button: redraw the list from its first page
     */
    public static async handleRefresh(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction,
        player: Player
    ): Promise<void> {
        await interaction.deferUpdate();
        await this.showPage(bot, client, interaction, player, 1);
    }

    /**
     * Handle queue delete message button
     */
    public static async handleDelete(
        _bot: Bot,
        _client: Client,
        interaction: ButtonInteraction,
        player: Player
    ): Promise<void> {
        await interaction.deferUpdate();

        if (player.setting.queuePage?.msg?.id === interaction.message.id) {
            player.setting.queuePage = null;
        }

        await interaction.message.delete().catch(() => { });
    }

    /**
     * Handle queue clear button
     */
    public static async handleClear(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction,
        player: Player
    ): Promise<void> {
        const lng = bot.guildLanguageManager?.get(interaction.guildId!);

        // Check admin permission
        if (bot.config.command.adminCommand.includes('clear')) {
            const member = interaction.member as GuildMember | null;
            if (!PermissionManager.isAdmin(bot, interaction.user.id, member)) {
                await interaction.reply({
                    embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_REQUIRE_ADMIN', { lng }))],
                    flags: MessageFlags.Ephemeral
                });
                return;
            }
        }


        // Check DJ permission
        if (bot.config.command.djCommand.includes('clear')) {
            const member = interaction.member as GuildMember;
            if (!PermissionManager.hasDJCommandPermission(bot, interaction.user.id, member, player)) {
                await interaction.reply({
                    embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_REQUIRE_DJ', { lng }))],
                    flags: MessageFlags.Ephemeral
                });
                return;
            }
        }

        await interaction.deferUpdate();
        player.queue.clear();

        if (bot.config.queuePersistence.enabled && client.queuePersistence) {
            await client.queuePersistence.saveQueue(player);
        }

        await this.showPage(bot, client, interaction, player, 1);
    }

    /**
     * The page the clicked list is showing, or the first one when that is no longer known
     * (the player was recreated, or a newer list took its place)
     * @private
     */
    private static getShownPage(interaction: ButtonInteraction, player: Player): number {
        const queuePage = player.setting.queuePage;
        return queuePage?.msg?.id === interaction.message.id ? queuePage.curPage : 1;
    }

    /**
     * Redraw the clicked list at a page, limited to the pages the queue has now
     * @private
     */
    private static async showPage(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction,
        player: Player,
        page: number
    ): Promise<void> {
        const maxPage = Math.max(1, Math.ceil(player.queue.tracks.length / this.QUEUE_PAGE_SIZE));

        player.setting.queuePage = {
            curPage: Math.min(Math.max(page, 1), maxPage),
            maxPage,
            msg: interaction.message
        };

        const lng = bot.guildLanguageManager?.get(interaction.guildId!);
        await this.updateQueueDisplay(bot, client, player, lng);
    }

    /**
     * Update queue display embed
     * @private
     */
    private static async updateQueueDisplay(
        bot: Bot,
        _client: Client,
        player: Player,
        lng?: string
    ): Promise<void> {
        if (!player.setting.queuePage) return;

        const page = player.setting.queuePage.curPage;
        const startIdx = (page - 1) * this.QUEUE_PAGE_SIZE;
        const endIdx = page * this.QUEUE_PAGE_SIZE;
        const totalTracks = player.queue.tracks.length;
        const maxPage = player.setting.queuePage.maxPage;

        let maxTitleLength = 80;

        const buildDescription = (titleLength: number): string => {
            const nowPlayingTitle = player.current?.title || bot.i18n.t('commands:UNKNOWN_USER', { lng });
            const truncatedNP = nowPlayingTitle.length > titleLength
                ? nowPlayingTitle.substring(0, titleLength) + '...'
                : nowPlayingTitle;

            let desc = `${bot.i18n.t('embeds:QUEUE_NOW_PLAYING', { lng })}\n${truncatedNP}\n${'─'.repeat(20)}\n`;

            const queueTracks = player.queue.tracks.slice(startIdx, endIdx);

            if (queueTracks.length < 1) {
                desc += `\n*${bot.i18n.t('embeds:QUEUE_EMPTY', { lng })}*`;
            } else {
                desc += `\n${bot.i18n.t('embeds:QUEUE_HEADER', { lng })}\n`;
                const entries = queueTracks.map((track: any, index: number) => {
                    let title = track.title;
                    if (title.length > titleLength) {
                        title = title.substring(0, titleLength) + '...';
                    }
                    const requesterId = track.requester?.id;
                    const requesterMention = requesterId ? `<@${requesterId}>` : (track.requester?.username || bot.i18n.t('commands:UNKNOWN_USER', { lng }));
                    return `${startIdx + index + 1}. ${title} **${formatTrackDuration(track)}** | ${requesterMention}`;
                });
                desc += entries.join('\n');
            }

            if (totalTracks > 0 && maxPage > 1) {
                desc += `\n\n${bot.i18n.t('events:MESSAGE_QUEUE_PAGE', { curPage: page, maxPage, lng })}`;
            }

            return desc;
        };

        let description = buildDescription(maxTitleLength);

        while (description.length > 4000 && maxTitleLength > 10) {
            maxTitleLength -= 10;
            description = buildDescription(maxTitleLength);
        }

        if (description.length > 4096) {
            description = description.substring(0, 4093) + '...';
        }

        const repeatMode = player.repeatMode;
        const row = ButtonsBuilder.createQueueButtons(lng);

        await player.setting.queuePage.msg?.edit({
            embeds: [embeds.queue(bot, description, this.getLoopModeLabel(bot, repeatMode, lng), lng)],
            components: [row],
            allowedMentions: { repliedUser: false }
        });
    }
}
