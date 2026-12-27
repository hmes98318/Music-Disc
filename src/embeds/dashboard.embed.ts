import { EmbedBuilder } from 'discord.js';
import type { Bot } from '../@types/index.js';


const connected = (bot: Bot, lng?: string) => {
    const embed_ = new EmbedBuilder()
        .setColor(bot.config.bot.embedsColors.success)
        .setDescription(bot.i18n.t('embeds:DASHBOARD_VOICE_CHANNEL_CONNECT_SUCCESS', { lng }));

    return embed_;
};

const disconnect = (bot: Bot, lng?: string) => {
    const embed_ = new EmbedBuilder()
        .setColor(bot.config.bot.embedsColors.message)
        .setDescription(bot.i18n.t('embeds:DASHBOARD_FINISH_PLAYING', { lng }));

    return embed_;
};

const dashboard = (bot: Bot, status: string, title: string, subtitle: string, url: string, thumbnail: string | null) => {
    const embed_ = new EmbedBuilder()
        .setColor(bot.config.bot.embedsColors.message)
        .setTitle(title)
        .setURL(url)
        .setThumbnail(thumbnail)
        .addFields({ name: status, value: subtitle })
        .setTimestamp();

    return embed_;
};
export { connected, disconnect, dashboard };