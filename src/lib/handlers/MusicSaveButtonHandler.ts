import { MessageFlags } from 'discord.js';
import { embeds } from '../../embeds/index.js';
import { formatTrackDuration } from '../../utils/functions/formatTrackDuration.js';
import type { Client, ButtonInteraction, GuildMember } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * Handler for music save button
 */
export class MusicSaveButtonHandler {
    public static async handle(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction,
        player: Player
    ): Promise<void> {
        const track = player.current;
        if (!track) return;

        const lng = bot.guildLanguageManager?.get(interaction.guildId!);
        const member = interaction.member as GuildMember;
        const subtitle = bot.i18n.t('events:MESSAGE_NOW_PLAYING_SUBTITLE', {
            author: track.author,
            label: formatTrackDuration(track),
            lng
        });

        member.user.send({ embeds: [embeds.save(bot, track.title, subtitle, track.uri, track.thumbnail!)] })
            .then(() => {
                interaction.reply({
                    embeds: [embeds.textSuccessMsg(bot, bot.i18n.t('events:MESSAGE_SEND_PRIVATE_MESSAGE', { lng }))],
                    flags: MessageFlags.Ephemeral
                }).catch(() => { });
            })
            .catch((error) => {
                bot.logger.error( bot.shardId, '[MusicSaveButtonHandler] Error sending DM: ' + error);
                interaction.reply({
                    embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_SEND_PRIVATE_MESSAGE', { lng }))],
                    flags: MessageFlags.Ephemeral
                }).catch(() => { });
            });
    }
}
