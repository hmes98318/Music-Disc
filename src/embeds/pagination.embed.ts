import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} from 'discord.js';

import { PageButtonId } from '../@types/index.js';
import { cst } from '../utils/constants.js';


const pageButtons = (
    page: number,
    totalPages: number,
    disabled = false,
): ActionRowBuilder<ButtonBuilder> => {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(PageButtonId.Previous)
            .setEmoji(cst.button.emoji.prev)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled || page <= 1),
        new ButtonBuilder()
            .setCustomId(PageButtonId.Next)
            .setEmoji(cst.button.emoji.next)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled || page >= totalPages),
    );
};

export { pageButtons };
