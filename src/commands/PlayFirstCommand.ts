import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory, LoadType } from '../@types/index.js';
import { RadioSession } from '../lib/RadioSession.js';
import { QueueLimitManager } from '../lib/QueueLimitManager.js';
import { PlayerSession } from '../lib/PlayerSession.js';
import { isM3uUrl } from '../utils/functions/isM3uUrl.js';

import type { Client, GuildMember } from 'discord.js';
import type { Player } from 'lavashark';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


export class PlayFirstCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'playfirst',
            aliases: ['pf', 'pp', 'prioritizePlay'],
            description: i18next.t('commands:CONFIG_PLAYFIRST_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_PLAYFIRST_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: true,
            showHelp: true,
            sendTyping: true,
            options: [
                {
                    name: 'playfirst',
                    description: i18next.t('commands:CONFIG_PLAYFIRST_OPTION_DESCRIPTION', { lng }),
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
            : context.getStringOption('playfirst');

        if (!str) {
            await context.replyEphemeralError(bot, context.t('commands:MESSAGE_PLAY_ARGS_ERROR'));
            return;
        }

        if (isM3uUrl(str)) {
            await context.replyEphemeralError(bot, context.t('commands:ERROR_M3U_USE_RADIO_IMPORT'));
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

        const voiceChannel = context.isMessage()
            ? context.getMessage().member?.voice.channel
            : context.getInteraction().guild!.members.cache.get(context.user.id)?.voice.channel;

        if (!voiceChannel) {
            await context.replyEphemeralError(bot, context.t('events:ERROR_NOT_IN_VOICE_CHANNEL'));
            return;
        }

        // Create or get player
        const player = await PlayerSession.ensure(bot, client, context, voiceChannel);
        if (!player) return;

        // Check queue limits before adding tracks
        const member = context.isMessage()
            ? context.getMessage().member
            : context.getInteraction().guild!.members.cache.get(context.user.id);

        const limitCheck = await this.#checkQueueLimits(bot, client, context, player, res, member);
        if (!limitCheck.canAdd) return;

        // Handle different load types
        if (!await this.#handleTracks(bot, client, context, player, res, limitCheck.tracksToAdd)) return;

        // React to indicate success (text commands only)
        if (context.isMessage()) {
            await context.react('👍');
        }

        // One reply for a slash command: a second one would replace the first
        if (limitCheck.partialWarning) {
            await context.replyWarning(bot, limitCheck.partialWarning);
        }
        else if (!context.isMessage()) {
            await context.replySuccess(bot, context.t('commands:MESSAGE_PLAY_MUSIC_ADD'));
        }
    }


    /**
     * Check queue limits before adding tracks
     * @private
     */
    async #checkQueueLimits(
        bot: Bot,
        client: Client,
        context: CommandContext,
        player: Player,
        res: any,
        member: GuildMember | null | undefined
    ): Promise<{ canAdd: boolean; tracksToAdd: number; partialWarning: string | null }> {
        const userId = context.user.id;
        const guildMember = member as GuildMember | null;
        const blocked = { canAdd: false, tracksToAdd: 0, partialWarning: null };

        // For single track
        if (res.loadType !== LoadType.PLAYLIST) {
            const check = QueueLimitManager.canAddSongs(bot, player, userId, guildMember, 1);

            if (!check.canAdd) {
                await context.replyEphemeralError(bot, QueueLimitManager.reachedMessage(context, check));
                return blocked;
            }

            return { canAdd: true, tracksToAdd: 1, partialWarning: null };
        }

        // For playlist
        const addition = QueueLimitManager.calculatePlaylistAddition(bot, player, userId, guildMember, res.tracks.length);

        if (addition.limitReached) {
            await context.replyEphemeralError(bot, QueueLimitManager.reachedMessage(context, addition));
            return blocked;
        }

        return {
            canAdd: true,
            tracksToAdd: addition.canAddCount,
            partialWarning: addition.willSkipCount > 0 ? QueueLimitManager.partialMessage(context, addition) : null
        };
    }

    /**
     * Handle adding and playing tracks with priority
     * @returns `false` after replying that playback did not start
     * @private
     */
    async #handleTracks(bot: Bot, client: Client, context: CommandContext, player: Player, res: any, tracksToAdd?: number): Promise<boolean> {
        const requester = context.isMessage() ? context.getMessage().author : context.getInteraction().user;

        // `prioritizePlay` would put the station into the queue: queue the request and end the station
        if (RadioSession.isActive(player)) {
            const requested = res.loadType === LoadType.PLAYLIST
                ? res.tracks.slice(0, tracksToAdd)
                : [res.tracks[0]];

            for (const track of requested) {
                track.setRequester(requester);
            }

            player.queue.tracks.unshift(...requested);
            await RadioSession.stop(player);
            return true;
        }

        if (res.loadType === LoadType.PLAYLIST) {
            const tracks = tracksToAdd !== undefined ? res.tracks.slice(0, tracksToAdd) : res.tracks;

            for (const t of tracks) {
                (t as any).requester = requester;
            }

            const firstTrack = tracks[0];
            const restTracks = tracks.slice(1);

            if (restTracks.length > 0) {
                player.queue.tracks.unshift(...restTracks);
            }

            const started = await PlayerSession.startPlayback(
                bot, client, context, player,
                () => player.prioritizePlay(firstTrack, requester as any),
            );
            if (started && player.current && client.dashboard) {
                await client.dashboard.update(player, player.current);
            }
            return started;
        }

        const track = res.tracks[0];
        return PlayerSession.startPlayback(
            bot, client, context, player,
            () => player.prioritizePlay(track, requester as any),
        );
    }
}
