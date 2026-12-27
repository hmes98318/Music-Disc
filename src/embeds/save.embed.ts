import { EmbedBuilder } from 'discord.js';
import type { Bot } from '../@types/index.js';


const save = (bot: Bot, title: string, subtitle: string, url: string, thumbnail: string | null) => {
    const embed_ = new EmbedBuilder()
        .setColor(bot.config.bot.embedsColors.message)
        .setTitle(title)
        .setURL(url)
        .setThumbnail(thumbnail)
        .setDescription(subtitle)
        .setTimestamp();

    return embed_;
};

export { save };