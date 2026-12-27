import {
    ActionRowBuilder,
    ButtonInteraction,
    Collection,
    StringSelectMenuBuilder,
    ComponentType,
} from 'discord.js';
import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory, LoadType, SelectButtonId } from '../@types/index.js';
import { embeds } from '../embeds/index.js';
import { QueueLimitManager } from '../lib/QueueLimitManager.js';
import { PlayerSession } from '../lib/PlayerSession.js';
import { toRequester } from '../utils/functions/toRequester.js';

import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';
import type { SearchResult } from 'lavashark/typings/src/@types/REST.types.js';


export class SearchCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'search',
            aliases: ['find'],
            description: i18next.t('commands:CONFIG_SEARCH_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_SEARCH_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: true,
            options: [
                {
                    name: 'search',
                    description: i18next.t('commands:CONFIG_SEARCH_OPTION_DESCRIPTION', { lng }),
                    type: 3,
                    required: true
                }
            ]
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        // Get search query
        const str = context.isMessage()
            ? context.args.join(' ')
            : context.getStringOption('search');

        if (!str) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_PLAY_ARGS_ERROR'));
            return;
        }

        // Search for tracks
        let res;
        try {
            res = await client.lavashark.search(str);
        } catch (error) {
            bot.logger.child('Command').error('Search failed', error);
            await context.replyEphemeralError(bot, context.t('commands:ERROR_PLAY_SEARCH', {
                reason: error instanceof Error ? error.message : String(error)
            }));
            return;
        }

        // Handle search results
        if (res.loadType === LoadType.ERROR) {
            bot.logger.child('Command').error('Search failed', undefined, { response: JSON.stringify(res) });
            await context.replyEphemeralError(bot, context.t('commands:ERROR_PLAY_SEARCH', {
                reason: res.exception?.message ?? 'Unknown error'
            }));
            return;
        }
        else if (res.loadType === LoadType.EMPTY) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_PLAY_SEARCH_NO_MATCH'));
            return;
        }

        const voiceChannel = context.member.voice.channel;

        if (!voiceChannel) {
            await context.replyEphemeralError(bot, context.t('events:ERROR_NOT_IN_VOICE_CHANNEL'));
            return;
        }

        // Create or get player
        const player = await PlayerSession.ensure(bot, client, context, voiceChannel);
        if (!player) return;

        // React to indicate success (text commands only)
        if (context.isMessage()) {
            await context.react('👍');
        }

        // Handle different load types
        if (res.loadType === LoadType.PLAYLIST) {
            await this.#handlePlaylist(bot, client, context, player, res);
        }
        else if (res.tracks.length === 1) {
            await this.#handleSingleTrack(bot, client, context, player, res);
        }
        else {
            await this.#handleMusicSelection(bot, client, context, player, res);
        }
    }


    /**
     * Handle playlist load type
     * @private
     */
    async #handlePlaylist(bot: Bot, client: Client, context: CommandContext, player: Player, res: SearchResult): Promise<void> {
        const userId = context.user.id;
        const playlistSize = res.tracks.length;
        
        // Check queue limits for playlist
        const playlistCheck = QueueLimitManager.calculatePlaylistAddition(bot, player, userId, context.member, playlistSize);

        if (playlistCheck.limitReached) {
            await context.replyEphemeralError(bot, QueueLimitManager.reachedMessage(context, playlistCheck));
            return;
        }

        const requester = context.isMessage() ? context.getMessage().author : context.getInteraction().user;

        // Add only allowed tracks
        const tracksToAdd = playlistCheck.canAddCount < playlistSize ? res.tracks.slice(0, playlistCheck.canAddCount) : res.tracks;
        player.addTracks(tracksToAdd, toRequester(requester));

        if (!player.playing && !await PlayerSession.startPlayback(bot, client, context, player)) return;

        // Show appropriate message
        if (playlistCheck.willSkipCount > 0) {
            await context.replyWarning(bot, QueueLimitManager.partialMessage(context, playlistCheck));
        } else {
            await context.replySuccess(bot, context.t('commands:MESSAGE_PLAY_MUSIC_ADD'));
        }
    }

    /**
     * Handle single track
     * @private
     */
    async #handleSingleTrack(bot: Bot, client: Client, context: CommandContext, player: Player, res: SearchResult): Promise<void> {
        const userId = context.user.id;
        
        // Check queue limits for single track
        const checkResult = QueueLimitManager.canAddSongs(bot, player, userId, context.member, 1);
        
        if (!checkResult.canAdd) {
            await context.replyEphemeralError(bot, QueueLimitManager.reachedMessage(context, checkResult));
            return;
        }

        const requester = context.isMessage() ? context.getMessage().author : context.getInteraction().user;

        player.addTracks(res.tracks[0], toRequester(requester));

        if (!player.playing && !await PlayerSession.startPlayback(bot, client, context, player)) return;

        await context.replySuccess(bot, context.t('commands:MESSAGE_PLAY_MUSIC_ADD'));
    }

    /**
     * Handle interactive music selection
     * @private
     */
    async #handleMusicSelection(bot: Bot, client: Client, context: CommandContext, player: Player, res: SearchResult): Promise<void> {
        const userId = context.user.id;

        const select = new StringSelectMenuBuilder()
            .setCustomId(SelectButtonId.Music)
            .setPlaceholder(context.t('commands:MESSAGE_PLAY_SELECT_TITLE'))
            .setOptions(res.tracks.map((x) => {
                return {
                    label: x.title.length >= 25 ? x.title.substring(0, 22) + '...' : x.title,
                    description: context.t('commands:MESSAGE_PLAY_SELECT_DURATION', { label: x.duration.label }),
                    value: x.uri
                };
            }));

        const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
        const msg = await context.reply({ components: [row.toJSON()] });

        const collector = msg.createMessageComponentCollector({
            componentType: ComponentType.StringSelect,
            time: 20000, // 20s
            filter: i => i.user.id === context.user.id
        });

        collector.on('collect', async (i) => {
            if (i.customId !== SelectButtonId.Music) return;
            // The interaction handler answers the selection during maintenance
            if (bot.maintenanceManager.isEnabled()) return;

            // Joining the voice channel again can take longer than an interaction waits
            await i.deferUpdate();

            // The player of the menu may be gone by now: stopped, left or timed out
            let current = client.lavashark.getPlayer(player.guildId);
            if (!current) {
                const voiceChannel = i.member.voice.channel;
                if (!voiceChannel) {
                    await msg.edit({
                        embeds: [embeds.textErrorMsg(bot, context.t('events:ERROR_NOT_IN_VOICE_CHANNEL'))],
                        components: []
                    });
                    return;
                }

                const joined = await PlayerSession.ensure(bot, client, context, voiceChannel);
                if (!joined) return;
                current = joined;
            }

            // Check queue limits before adding selected track
            const checkResult = QueueLimitManager.canAddSongs(bot, current, userId, context.member, 1);

            if (!checkResult.canAdd) {
                await msg.edit({
                    embeds: [embeds.textErrorMsg(bot, QueueLimitManager.reachedMessage(context, checkResult))],
                    components: []
                });
                return;
            }

            const requester = context.isMessage() ? context.getMessage().author : context.getInteraction().user;

            const selected = res.tracks.find((x) => x.uri === i.values[0]);
            if (!selected) return;

            current.addTracks(selected, toRequester(requester));

            if (!current.playing && !await PlayerSession.startPlayback(bot, client, context, current)) {
                await msg.edit({ components: [] });
                return;
            }

            await msg.edit({
                embeds: [embeds.textSuccessMsg(bot, context.t('commands:MESSAGE_PLAY_MUSIC_ADD'))],
                components: []
            });
        });

        collector.on('end', async (collected: Collection<string, ButtonInteraction>, reason: string) => {
            if (reason === 'time' && collected.size === 0) {
                // Only the player the menu was opened with, and only while it is still idle
                if (client.lavashark.getPlayer(player.guildId) === player && !player.playing) {
                    await PlayerSession.destroy(bot, client, player);
                }

                await msg.edit({
                    embeds: [embeds.textErrorMsg(bot, context.t('commands:ERROR_TIME_EXPIRED'))],
                    components: []
                });
            }
        });
    }
}
