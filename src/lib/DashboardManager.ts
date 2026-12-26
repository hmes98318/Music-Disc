import { ChatInputCommandInteraction, Message } from 'discord.js';

import { embeds } from '../embeds/index.js';
import { DJManager } from './DjManager.js';
import { DJModeEnum } from '../@types/index.js';
import { ButtonsBuilder } from './builders/ButtonsBuilder.js';

import type { Logger } from './logger/Logger.js';
import type { Player, Track } from 'lavashark';
import type { Bot } from '../@types/index.js';
import type { Client, SendableChannels } from 'discord.js';


type DashboardTarget = ChatInputCommandInteraction | Message | SendableChannels;


/**
 * Dashboard management system for music playback control
 * Handles initialization, updates, and cleanup of dashboard messages
 */
export class DashboardManager {
    readonly #log: Logger;
    readonly #bot: Bot;
    readonly #client: Client;
    readonly #updatePromises = new Map<string, Promise<void>>();

    constructor(bot: Bot, client: Client) {
        this.#bot = bot;
        this.#log = bot.logger.child('Dashboard');
        this.#client = client;
    }

    /**
     * Initialize dashboard in a channel.
     * Serialized with updates and destroys so no two dashboard messages
     * can ever be created for the same player at the same time.
     */
    public async initialize(
        target: DashboardTarget,
        player: Player
    ): Promise<void> {
        if (this.#client.shutdown?.isActive) {
            return;
        }

        return this.#enqueue(
            player,
            () => this.#performInitialize(target, player),
        );
    }

    async #performInitialize(
        target: DashboardTarget,
        player: Player
    ): Promise<void> {
        // The player may be stopped while this waited for its turn
        if (this.#isStopped(player)) {
            return;
        }

        let channel: SendableChannels | null;

        if (target instanceof Message) {
            channel = target.channel.isSendable() ? target.channel : null;
        }
        else if (target instanceof ChatInputCommandInteraction) {
            channel = target.channel?.isSendable() ? target.channel : null;
        }
        else {
            channel = target;
        }

        if (!channel) {
            throw new TypeError('Dashboard target does not have a sendable channel');
        }

        if (player.dashboardMsg) {
            try {
                await player.dashboardMsg.delete();
            } catch (_) {}
            player.dashboardMsg = null;
        }

        const lng = this.#bot.guildLanguageManager?.get(player.guildId);

        // Remove stale dashboards from earlier sessions (e.g. after a bot
        // restart the in-memory reference is gone) so only the new one stays
        const dashboardTitle = this.#bot.i18n.t('embeds:DASHBOARD_TITLE', { lng });
        try {
            if ('messages' in channel) {
                const messages = await channel.messages.fetch({ limit: 30 });
                for (const message of messages.values()) {
                    if (message.author.id === this.#client.user?.id &&
                        message.embeds.some((embed) => embed.title === dashboardTitle)) {
                        await message.delete().catch(() => {});
                    }
                }
            }
        } catch (_) {}

        player.dashboardMsg = await channel.send({
            embeds: [embeds.connected(this.#bot, lng)],
            components: []
        });
    }

    /**
     * Whether the player was stopped, which can happen while an operation waits for its turn
     */
    #isStopped(player: Player): boolean {
        return this.#client.lavashark.getPlayer(player.guildId) !== player;
    }

    /**
     * Update dashboard with current track and player state (smart edit or re-send to bottom)
     */
    public async update(player: Player, track: Track): Promise<void> {
        if (this.#client.shutdown?.isActive) {
            return;
        }

        return this.#enqueue(player, () => this.#performUpdate(player, track));
    }

    async #performUpdate(player: Player, track: Track): Promise<void> {
        if (this.#isStopped(player)) {
            return;
        }

        const lng = this.#bot.guildLanguageManager?.get(player.guildId);
        let subtitle = await this.#buildSubtitle(player, track, lng);
        const buttons = ButtonsBuilder.createDashboardButtons(player, lng);

        const safeTitle = track.title.length > 256
            ? track.title.substring(0, 253) + '...'
            : track.title;

        if (subtitle.length > 1024) {
            subtitle = subtitle.substring(0, 1021) + '...';
        }

        const cachedChannel = player.textChannelId
            ? this.#client.channels.cache.get(player.textChannelId)
            : null;
        const dashboardChannel = player.dashboardMsg?.channel;
        const channel = (dashboardChannel?.isSendable() ? dashboardChannel : null) ??
            (cachedChannel?.isSendable() ? cachedChannel : null);

        if (!channel) {
            this.#log.error('The channel of the dashboard is missing or invalid');
            return;
        }

        const embedPayload = {
            embeds: [embeds.dashboard(
                this.#bot,
                this.#bot.i18n.t('embeds:DASHBOARD_TITLE', { lng }),
                safeTitle,
                subtitle,
                track.uri,
                track.thumbnail!
            )],
            components: [buttons]
        };

        if (player.dashboardMsg) {
            try {
                const lastMsgId = 'lastMessageId' in channel
                    ? channel.lastMessageId
                    : null;
                if (!lastMsgId || lastMsgId === player.dashboardMsg.id) {
                    await player.dashboardMsg.edit(embedPayload);
                    return;
                }
            } catch (_) {}

            // The dashboard is no longer the last message: move it to the
            // bottom. A replacement is only sent after the old one was
            // actually deleted, otherwise the message is refreshed in place
            // and no duplicate can ever appear.
            let deleted = false;
            try {
                await player.dashboardMsg.delete();
                deleted = true;
            } catch (_) {}

            if (!deleted) {
                try {
                    await player.dashboardMsg.edit(embedPayload);
                    return;
                } catch (_) {
                    // Message is gone: drop the reference and send a new one
                    player.dashboardMsg = null;
                }
            }
            else {
                player.dashboardMsg = null;
            }
        }

        try {
            player.dashboardMsg = await channel.send(embedPayload);
        } catch (error) {
            this.#log.error('Failed to update the dashboard', error);
        }
    }

    /**
     * Delete the dashboard message and wait until it is gone.
     * Serialized with updates, so a queued update cannot bring it back.
     */
    public async remove(player: Player): Promise<void> {
        return this.#enqueue(player, async () => {
            const message = player.dashboardMsg;
            player.dashboardMsg = null;
            // It may already be deleted by someone else
            await message?.delete().catch(() => {});
        });
    }

    /**
     * Destroy dashboard and show disconnect message.
     * The message reference is kept so the next initialize() deletes it and
     * the next update() reuses it instead of leaving a stale duplicate.
     * Serialized with updates so a queued update can never race the destroy.
     */
    public async destroy(player: Player): Promise<void> {
        return this.#enqueue(player, () => this.#performDestroy(player));
    }

    async #performDestroy(player: Player): Promise<void> {
        if (!player.dashboardMsg) {
            return;
        }

        const lng = this.#bot.guildLanguageManager?.get(player.guildId);

        try {
            await player.dashboardMsg.edit({
                embeds: [embeds.disconnect(this.#bot, lng)],
                components: []
            });
        } catch (error) {
            this.#log.error('Failed to delete the dashboard', error);
        }
    }

    /**
     * Serialize dashboard operations for one guild. Failures are logged and
     * do not poison later queued work or reject event-handler promises.
     */
    async #enqueue(
        player: Player,
        operation: () => Promise<void>,
    ): Promise<void> {
        const guildId = player.guildId;
        const previous = this.#updatePromises.get(guildId) ?? Promise.resolve();
        const current = previous.then(operation);
        const queueTail = current.catch((error) => {
            this.#log.error('Dashboard operation failed', error, { guildId });
        });
        this.#updatePromises.set(guildId, queueTail);

        try {
            await queueTail;
        } finally {
            if (this.#updatePromises.get(guildId) === queueTail) {
                this.#updatePromises.delete(guildId);
            }
        }
    }

    /**
     * Build subtitle with track info, volume, repeat mode, and DJ info
     */
    async #buildSubtitle(player: Player, track: Track, lng?: string): Promise<string> {
        const repeatModeLabel = this.#getRepeatModeLabel(player.repeatMode, lng);

        const currentVolume = player.volume ??
            player.setting?.volume ??
            this.#bot.guildVolumeManager?.get(player.guildId) ??
            this.#bot.config.bot.volume.default;

        let subtitle = this.#bot.i18n.t('embeds:DASHBOARD_SUBTITLE', {
            author: track.author,
            duration: track.duration.label,
            volume: currentVolume,
            repeatMode: repeatModeLabel,
            lng
        });

        // Add requester info
        const requesterId = track.requester?.id;
        if (requesterId) {
            subtitle += this.#bot.i18n.t('embeds:DASHBOARD_REQUESTER_INFO', { requesterId, lng });
        }

        // Add Dynamic DJ info (only if DYNAMIC mode AND a DJ is assigned)
        if (this.#bot.config.bot.djMode === DJModeEnum.DYNAMIC && player.djUsers && player.djUsers.size > 0) {
            try {
                const guild = this.#client.guilds.cache.get(player.guildId);
                const djDisplay = await DJManager.getDJDisplayString(this.#bot, this.#client, guild, player);
                subtitle += this.#bot.i18n.t('embeds:DASHBOARD_DJ_INFO', { djDisplay, lng });
            } catch (_) {
                // Ignore errors in DJ display
            }
        }

        return subtitle;
    }

    /**
     * Get repeat mode label for display
     */
    #getRepeatModeLabel(repeatMode: number, lng?: string): string {
        const methods = [
            this.#bot.i18n.t('commands:REPEAT_MODE_OFF', { lng }),
            this.#bot.i18n.t('commands:REPEAT_MODE_SINGLE', { lng }),
            this.#bot.i18n.t('commands:REPEAT_MODE_ALL', { lng })
        ];
        return methods[repeatMode] || methods[0];
    }
}
