import { Events } from 'discord.js';

import { BaseDiscordEvent } from './base/BaseDiscordEvent.js';
import { DJManager } from '../../lib/DjManager.js';
import { PlayerSession } from '../../lib/PlayerSession.js';
import { PlaylistSession } from '../../lib/PlaylistSession.js';
import { DJModeEnum } from '../../@types/index.js';

import type { Client, VoiceBasedChannel, VoiceState } from 'discord.js';
import type { Bot } from '../../@types/index.js';


/**
 * VoiceStateUpdate event handler
 * Handles voice state changes for auto-leave and DJ management
 */
export class VoiceStateUpdateEvent extends BaseDiscordEvent<Events.VoiceStateUpdate> {
    public getEventName(): Events.VoiceStateUpdate {
        return Events.VoiceStateUpdate;
    }

    public async execute(bot: Bot, client: Client, oldState: VoiceState, newState: VoiceState): Promise<void> {
        // If the channel ID is the same, the function immediately terminates since it involves a state change such as muting or screen sharing
        if (oldState.channelId === newState.channelId) return;

        const display = bot.config.bot.displayVoiceState ?? true;
        const blacklist = bot.config.blacklist || [];

        if (newState.channelId === null) {
            // User left a voice channel
            await this.#handleUserLeave(bot, client, oldState, display, blacklist);
        }
        else if (oldState.channelId === null) {
            // User joined a voice channel
            await this.#handleUserJoin(bot, client, newState, display, blacklist);
        }
        else {
            // User moved between voice channels
            await this.#handleUserMove(bot, client, oldState, newState, display, blacklist);
        }
    }

    /**
     * Handle user leaving voice channel
     * @private
     */
    async #handleUserLeave(
        bot: Bot,
        client: Client,
        oldState: VoiceState,
        display: boolean,
        blacklist: string[]
    ): Promise<void> {
        if (display) {
            bot.logger.child('VoiceState').debug('Member left a voice channel', { guild: oldState.member?.guild.name, user: oldState.member?.user.username });
        }

        // If the member who left is a bot, ignore
        if (oldState.member?.user.bot) return;

        const player = client.lavashark.getPlayer(oldState.guild.id);
        if (!player) return;

        const botChannelId = player.voiceChannelId;
        const oldChannelId = oldState.channel?.id;

        if (botChannelId !== oldChannelId) return;

        // Handle DJ leaving in DYNAMIC mode
        if (bot.config.bot.djMode === DJModeEnum.DYNAMIC && oldState.member && oldState.channel) {
            const userId = oldState.member.user.id;
            if (DJManager.isDJ(bot, userId, oldState.member, player)) {
                DJManager.handleDJLeave(bot, client, player, userId, oldState.channel);
            }
        }

        // Clear existing timeout if channel has valid members
        if (!this.#checkBlacklistUsers(bot, oldState.channel, blacklist)) {
            this.#clearTimeout(player);
        }

        // If channel only has bot or blacklisted users, start auto-leave timeout
        if (oldState.channel!.members.size <= 1 || this.#checkBlacklistUsers(bot, oldState.channel, blacklist)) {
            this.#startAutoLeaveTimeout(bot, client, player, oldState.guild.id);
        }
    }

    /**
     * Handle user joining voice channel
     * @private
     */
    async #handleUserJoin(
        bot: Bot,
        client: Client,
        newState: VoiceState,
        display: boolean,
        blacklist: string[]
    ): Promise<void> {
        if (display) {
            bot.logger.child('VoiceState').debug('Member joined a voice channel', {
                guild: newState.member?.guild.name,
                user: newState.member?.user.username,
                channel: newState.channel?.name
            });
        }

        // If the member who joined is a bot, ignore
        if (newState.member?.user.bot) return;

        const player = client.lavashark.getPlayer(newState.guild.id);
        if (!player) return;

        const botChannelId = player.voiceChannelId;
        const newChannelId = newState.channel?.id;

        if (botChannelId !== newChannelId) return;

        // If only blacklisted users in channel, start timeout
        if (this.#checkBlacklistUsers(bot, newState.channel, blacklist)) {
            this.#startAutoLeaveTimeout(bot, client, player, newState.guild.id);
        }

        // If valid members joined, clear timeout
        if (newState.channel!.members.size >= 2 && !this.#checkBlacklistUsers(bot, newState.channel, blacklist)) {
            this.#clearTimeout(player);
        }
    }

    /**
     * Handle user moving between voice channels
     * @private
     */
    async #handleUserMove(
        bot: Bot,
        client: Client,
        oldState: VoiceState,
        newState: VoiceState,
        display: boolean,
        blacklist: string[]
    ): Promise<void> {
        if (display) {
            bot.logger.child('VoiceState').debug('Member moved to another voice channel', {
                guild: newState.member?.guild.name,
                user: newState.member?.user.username,
                from: oldState.channel?.name,
                to: newState.channel?.name
            });
        }

        // If the member who moved is a bot, ignore
        if (oldState.member?.user.bot) return;

        const player = client.lavashark.getPlayer(oldState.guild.id);
        if (!player) return;

        const botChannelId = player.voiceChannelId;
        const oldChannelId = oldState.channel?.id;
        const newChannelId = newState.channel?.id;

        // Handle leaving bot's channel
        if (botChannelId === oldChannelId) {
            // Handle DJ leaving in DYNAMIC mode
            if (bot.config.bot.djMode === DJModeEnum.DYNAMIC && oldState.member && oldState.channel) {
                const userId = oldState.member.user.id;
                if (DJManager.isDJ(bot, userId, oldState.member, player)) {
                    DJManager.handleDJLeave(bot, client, player, userId, oldState.channel);
                }
            }

            // Clear timeout if valid members remain
            if (!this.#checkBlacklistUsers(bot, oldState.channel, blacklist)) {
                this.#clearTimeout(player);
            }

            // Start timeout if only bot or blacklisted users remain
            if (oldState.channel!.members.size <= 1 || this.#checkBlacklistUsers(bot, oldState.channel, blacklist)) {
                this.#startAutoLeaveTimeout(bot, client, player, oldState.guild.id);
            }
        }
        // Handle joining bot's channel
        else if (botChannelId === newChannelId) {
            // Start timeout if only blacklisted users
            if (this.#checkBlacklistUsers(bot, newState.channel, blacklist)) {
                this.#startAutoLeaveTimeout(bot, client, player, newState.guild.id);
            }

            // Clear timeout if valid members joined
            if (newState.channel!.members.size >= 2 && !this.#checkBlacklistUsers(bot, newState.channel, blacklist)) {
                this.#clearTimeout(player);
            }
        }
    }

    /**
     * Check if channel only has blacklisted users (excluding bots)
     * Checks both static config blacklist and dynamic BlacklistManager
     * @private
     */
    #checkBlacklistUsers(bot: Bot, channel: VoiceBasedChannel | null, blacklist: string[]): boolean {
        if (!channel) return false;
        const membersInChannel = channel.members.filter(member => !member.user.bot);
        if (membersInChannel.size === 0) return false;
        return membersInChannel.every(member =>
            blacklist.includes(member.user.id) || (bot.blacklistManager?.has(member.user.id) ?? false)
        );
    }

    /**
     * Start auto-leave timeout
     * @private
     */
    #startAutoLeaveTimeout(bot: Bot, client: Client, player: any, guildId: string): void {
        this.#clearTimeout(player);

        player.autoLeaveTimeout = setTimeout(async () => {
            try {
                // Clean up queue persistence before leaving
                if (bot.config.queuePersistence.enabled && client.queuePersistence) {
                    client.queuePersistence.stopPeriodicSave(guildId);
                    client.queuePersistence.deleteQueue(guildId);
                }

                if (bot.config.bot.autoLeave.enabled) {
                    const activePlayer = client.lavashark.getPlayer(guildId);
                    if (activePlayer) {
                        await PlayerSession.destroy(bot, client, activePlayer);
                    }
                }
                else {
                    PlaylistSession.cancel(player);
                    player.queue.clear();
                    await player.skip();
                    await client.dashboard.destroy(player);
                }
            }
            catch (error) {
                bot.logger.child('VoiceState').error('Failed to leave after the timeout', error, { guildId });
            }
        }, bot.config.bot.autoLeave.cooldown);
    }

    /**
     * Clear auto-leave timeout
     * @private
     */
    #clearTimeout(player: any): void {
        if (player.autoLeaveTimeout) {
            clearTimeout(player.autoLeaveTimeout);
            player.autoLeaveTimeout = undefined;
        }
    }
}
