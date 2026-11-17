import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';
import { embeds } from '../embeds/index.js';
import { PlayerSession } from '../lib/PlayerSession.js';
import { RadioSession } from '../lib/RadioSession.js';
import { formatTrackDuration } from '../utils/functions/formatTrackDuration.js';

import type { Client, GuildMember } from 'discord.js';
import type { Track } from 'lavashark';
import type { CommandContext } from './base/CommandContext.js';
import type { Bot, CommandMetadata } from '../@types/index.js';


/**
 * PlayLast command - Replay the current or last played song
 */
export class PlayLastCommand extends BaseCommand {
    public getMetadata(_bot: Bot, lng?: string): CommandMetadata {
        return {
            name: 'playlast',
            aliases: [],
            description: i18next.t('commands:CONFIG_PLAYLAST_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_PLAYLAST_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: false,
            showHelp: true,
            sendTyping: true,
            options: []
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const guildId = context.guildId;
        if (!guildId) return;

        // Check if user is in a voice channel
        const member = context.isMessage()
            ? context.getMessage().member as GuildMember | null
            : context.getInteraction().member as GuildMember | null;

        const voiceChannel = member?.voice.channel;
        if (!voiceChannel) {
            await context.replyEphemeralError(bot, context.t('events:ERROR_NOT_IN_VOICE_CHANNEL'));
            return;
        }

        const player = client.lavashark.getPlayer(guildId);

        // If player exists and queue is NOT empty: deny
        if (player && player.queue.tracks.length > 0) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_PLAYLAST_QUEUE_NOT_EMPTY'));
            return;
        }

        // If player exists and is playing a song (queue IS empty): re-add current track.
        // A radio station is not repeated: the last played song takes its place below.
        if (player && player.playing && player.current && !RadioSession.isActive(player)) {
            const requester = context.isMessage() ? context.getMessage().author : context.getInteraction().user;
            // The track event announces the addition in the channel of this command.
            // A restored player has no command yet.
            player.metadata = context.isMessage() ? context.getMessage() : context.getInteraction();
            player.addTracks(player.current, requester as any);
            await this.#confirmAdded(bot, context);
            return;
        }

        // No player or not playing: check for last played track
        const lastTrack = client.lastPlayedTracks.get(guildId);
        if (!lastTrack) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_PLAYLAST_NO_LAST_TRACK'));
            return;
        }

        // Create a player and play the last track
        const newPlayer = await PlayerSession.ensure(bot, client, context, voiceChannel);
        if (!newPlayer) return;

        const requester = context.isMessage() ? context.getMessage().author : context.getInteraction().user;
        const curVolume = PlayerSession.getVolume(bot, newPlayer);

        // A radio is playing: the track event announces the addition and stops the radio
        const announced = newPlayer.playing;

        newPlayer.addTracks(lastTrack, requester as any);

        if (announced) {
            await this.#confirmAdded(bot, context);
            return;
        }

        await newPlayer.setVolume(curVolume);
        await newPlayer.play()
            .catch(async (error) => {
                bot.logger.child('Command').error('Failed to play the track', error);
                await context.replyError(bot, context.t('commands:ERROR_PLAY_MUSIC', { reason: JSON.stringify(error) }));
                return PlayerSession.destroy(bot, client, newPlayer);
            });

        await this.#replyWithTrackEmbed(bot, client, context, lastTrack);
    }

    /**
     * Confirm a track that was added to a playing queue, without repeating its announcement
     * @private
     */
    async #confirmAdded(bot: Bot, context: CommandContext): Promise<void> {
        if (context.isMessage()) {
            await context.react('👍');
        }
        else {
            await context.replySuccess(bot, context.t('commands:MESSAGE_PLAY_MUSIC_ADD'));
        }
    }

    /**
     * Reply with a rich embed showing track info
     * @private
     */
    async #replyWithTrackEmbed(bot: Bot, client: Client, context: CommandContext, track: Track): Promise<void> {
        const subtitle = context.t('events:MESSAGE_NOW_PLAYING_SUBTITLE', {
            author: track.author,
            label: formatTrackDuration(track)
        });

        await context.reply({
            embeds: [embeds.addTrack(bot, track.title, subtitle, track.uri, track.thumbnail!, context.language)]
        });
    }
}
