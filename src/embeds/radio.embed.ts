import { EmbedBuilder, escapeMarkdown } from 'discord.js';

import type { HexColorString } from 'discord.js';
import type { Bot } from '../@types/index.js';
import type { RadioStation } from '../lib/RadioStationManager.js';


export const RADIO_LIST_PAGE_SIZE = 20;

const radioList = (
    bot: Bot,
    stations: RadioStation[],
    page: number,
    lng?: string,
): EmbedBuilder => {
    const totalPages = Math.ceil(stations.length / RADIO_LIST_PAGE_SIZE);
    const start = (page - 1) * RADIO_LIST_PAGE_SIZE;
    const description = stations
        .slice(start, start + RADIO_LIST_PAGE_SIZE)
        .map((station, index) => `**${start + index + 1}.** ${escapeMarkdown(station.name)}`)
        .join('\n');

    return new EmbedBuilder()
        .setColor(bot.config.bot.embedsColors.message as HexColorString | number)
        .setTitle(bot.i18n.t('commands:MESSAGE_RADIO_LIST_TITLE', { count: stations.length, lng }))
        .setDescription(description)
        .setFooter({
            text: bot.i18n.t('commands:MESSAGE_FOOTER_PAGE', { page, totalPages, lng }),
        })
        .setTimestamp();
};

export { radioList };
