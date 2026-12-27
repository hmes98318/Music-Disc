import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import i18next from 'i18next';
import { cst } from '../../utils/constants.js';
import { DashboardButtonId, QueueButtonId } from '../../@types/index.js';

import type { Player } from 'lavashark';


/**
 * Builder class for creating button components
 */
export class ButtonsBuilder {
    /**
     * Creates a complete set of dashboard control buttons
     * @static
     * @param {Player} player - The lavashark player instance
     * @returns {ActionRowBuilder<ButtonBuilder>} ActionRow containing all dashboard buttons
     */
    public static createDashboardButtons(player: Player, _lng?: string): ActionRowBuilder<ButtonBuilder> {
        const playing = !player.paused;

        const playPauseButton = new ButtonBuilder()
            .setCustomId(DashboardButtonId.PlayPause)
            .setEmoji(playing ? cst.button.emoji.pause : cst.button.emoji.play)
            .setStyle(playing ? ButtonStyle.Secondary : ButtonStyle.Success);

        const skipButton = new ButtonBuilder()
            .setCustomId(DashboardButtonId.Skip)
            .setEmoji(cst.button.emoji.skip)
            .setStyle(ButtonStyle.Secondary);

        const stopButton = new ButtonBuilder()
            .setCustomId(DashboardButtonId.Stop)
            .setEmoji(cst.button.emoji.stop)
            .setStyle(ButtonStyle.Danger);

        const loopButton = new ButtonBuilder()
            .setCustomId(DashboardButtonId.Loop)
            .setEmoji(cst.button.emoji.loop)
            .setStyle(ButtonStyle.Secondary);

        const shuffleButton = new ButtonBuilder()
            .setCustomId(DashboardButtonId.Shuffle)
            .setEmoji(cst.button.emoji.shuffle)
            .setStyle(ButtonStyle.Secondary);

        return new ActionRowBuilder<ButtonBuilder>()
            .addComponents(playPauseButton, skipButton, stopButton, loopButton, shuffleButton);
    }

    /**
     * Creates queue pagination buttons
     * @static
     * @returns {ActionRowBuilder<ButtonBuilder>} ActionRow containing queue navigation buttons
     */
    public static createQueueButtons(lng?: string): ActionRowBuilder<ButtonBuilder> {
        const prevButton = new ButtonBuilder()
            .setCustomId(QueueButtonId.Previous)
            .setEmoji(cst.button.emoji.prev)
            .setStyle(ButtonStyle.Secondary);

        const nextButton = new ButtonBuilder()
            .setCustomId(QueueButtonId.Next)
            .setEmoji(cst.button.emoji.next)
            .setStyle(ButtonStyle.Secondary);

        const refreshButton = new ButtonBuilder()
            .setCustomId(QueueButtonId.Refresh)
            .setEmoji(cst.button.emoji.refresh)
            .setStyle(ButtonStyle.Secondary);

        const delButton = new ButtonBuilder()
            .setCustomId(QueueButtonId.Delete)
            .setLabel(i18next.t(cst.button.label.delete, { lng }))
            .setStyle(ButtonStyle.Primary);

        const clsButton = new ButtonBuilder()
            .setCustomId(QueueButtonId.Clear)
            .setLabel(i18next.t(cst.button.label.clear, { lng }))
            .setStyle(ButtonStyle.Danger);

        return new ActionRowBuilder<ButtonBuilder>()
            .addComponents(prevButton, nextButton, refreshButton, delButton, clsButton);
    }
}
