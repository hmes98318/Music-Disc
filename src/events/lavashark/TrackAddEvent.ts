import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { embeds } from '../../embeds/index.js';
import { RadioSession } from '../../lib/RadioSession.js';

import type { Client, MessageCreateOptions } from 'discord.js';
import type { Player, Track } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/**
 * TrackAdd event handler
 * Handles notification when tracks are added to queue
 */
export class TrackAddEvent extends BaseLavaSharkEvent<'trackAdd'> {
    public getEventName(): 'trackAdd' {
        return 'trackAdd';
    }

    public async execute(bot: Bot, client: Client, player: Player, tracks: Track | Track[]): Promise<void> {
        if (!player.playing) return;

        // PLAYLIST_LOADED
        if (Array.isArray(tracks)) {
            await this.#handlePlaylistAdd(bot, client, player, tracks);
        }
        // TRACK_LOADED
        else {
            await this.#handleTrackAdd(bot, client, player, tracks);
        }

        // Radio requests do not occupy the queue. Any subsequent request
        // takes over immediately while the newly added tracks stay queued.
        await RadioSession.stop(player);

        // Save queue state to persistence
        if (bot.config.queuePersistence.enabled) {
            await client.queuePersistence.saveQueue(player);
        }

        // Refresh dashboard
        if (player.current && !player.dashboardMsg && player.metadata) {
            await client.dashboard.initialize(player.metadata, player);
        }
        // Read again: the player may have been stopped in the meantime
        if (player.current) {
            await client.dashboard.update(player, player.current);
        }
    }

    /**
     * Send a message to the channel of the command that added the tracks
     * @private
     */
    async #announce(player: Player, message: MessageCreateOptions): Promise<void> {
        const channel = player.metadata?.channel;
        if (channel && 'send' in channel) {
            await channel.send(message);
        }
    }

    /**
     * Handle playlist addition
     * @private
     */
    async #handlePlaylistAdd(bot: Bot, _client: Client, player: Player, playlist: Track[]): Promise<void> {
        const firstTrack = playlist[0];

        if (!firstTrack) return;

        const lng = bot.guildLanguageManager.get(player.guildId);
        const subtitle = bot.i18n.t('events:MESSAGE_NOW_PLAYING_SUBTITLE', {
            author: firstTrack.author,
            label: firstTrack.duration.label,
            lng
        });

        await this.#announce(player, {
            embeds: [embeds.addPlaylist(bot, firstTrack.title, subtitle, firstTrack.uri, firstTrack.thumbnail, lng)]
        });
    }

    /**
     * Handle single track addition
     * @private
     */
    async #handleTrackAdd(bot: Bot, _client: Client, player: Player, track: Track): Promise<void> {
        const lng = bot.guildLanguageManager.get(player.guildId);
        const subtitle = bot.i18n.t('events:MESSAGE_NOW_PLAYING_SUBTITLE', {
            author: track.author,
            label: track.duration.label,
            lng
        });

        await this.#announce(player, {
            embeds: [embeds.addTrack(bot, track.title, subtitle, track.uri, track.thumbnail, lng)]
        });
    }
}
