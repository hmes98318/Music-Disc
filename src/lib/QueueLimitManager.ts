import { PermissionFlagsBits } from 'discord.js';
import { DJManager } from './DjManager.js';
import { RadioSession } from './RadioSession.js';

import type { GuildMember } from 'discord.js';
import type { Player } from 'lavashark';
import type { CommandContext } from '../commands/base/CommandContext.js';
import type { Bot } from '../@types/index.js';


/** The limit that decides how many more songs fit: the user's own, or the one of the whole queue */
export type QueueLimitScope = 'user' | 'queue';

/** How many more songs fit, with the count and the limit of the scope that decides it */
export interface QueueLimitState {
    scope: QueueLimitScope;
    currentCount: number;
    limit: number;
    availableSlots: number;
}

/** How much of a playlist fits into the queue */
export interface PlaylistAddition extends QueueLimitState {
    canAddCount: number;
    willSkipCount: number;
    limitReached: boolean;
}

/**
 * Manager for handling queue limit checks per user
 */
export class QueueLimitManager {
    /**
     * Get the maximum number of songs a user can have in the queue
     * @param bot - Bot instance
     * @param userId - User ID to check
     * @param member - Guild member object
     * @param player - Optional player instance for DJ checks
     * @returns The maximum number of songs allowed for this user
     */
    public static getUserLimit(bot: Bot, userId: string, member: GuildMember | null, player?: Player): number {
        const config = bot.config.bot.maxQueuedSongs;

        // If feature is disabled, return unlimited (Infinity)
        if (!config.enabled) {
            return Infinity;
        }

        // Admins always bypass (unlimited)
        if (member?.permissions.has(PermissionFlagsBits.Administrator)) {
            return Infinity;
        }

        // Check if user is admin in bot config
        if (bot.config.bot.admin.includes(userId)) {
            return Infinity;
        }

        let maxLimit = config.default;

        // Check custom role limits (use highest limit if user has multiple roles)
        if (member && Object.keys(config.roles).length > 0) {
            const userRoles = member.roles.cache.map(r => r.id);
            
            for (const roleId of userRoles) {
                if (config.roles[roleId] !== undefined) {
                    const roleLimit = config.roles[roleId];
                    if (roleLimit > maxLimit) {
                        maxLimit = roleLimit;
                    }
                }
            }
            
            // If user had a custom role limit, return it (don't check DJ)
            if (maxLimit !== config.default) {
                return maxLimit;
            }
        }

        // Check if user is DJ (use DJ limit)
        if (DJManager.isDJ(bot, userId, member, player)) {
            return config.djs;
        }

        // Return default limit
        return maxLimit;
    }

    /**
     * Count how many songs a user currently has in the queue
     * @param player - Player instance
     * @param userId - User ID to count songs for
     * @returns Number of songs the user has in the queue
     */
    public static countUserSongsInQueue(player: Player, userId: string): number {
        let count = 0;

        // Count songs in the queue
        if (player.queue && player.queue.tracks) {
            count = player.queue.tracks.filter(track => track.requester?.id === userId).length;
        }

        // Check if current track is also from this user; a radio station is not a queued song
        if (!RadioSession.isActive(player) && player.current?.requester?.id === userId) {
            count++;
        }

        return count;
    }

    /**
     * Get the total number of songs currently in the queue (all users)
     * @param player - Player instance
     * @returns Total number of songs in the queue
     */
    public static getTotalQueueSize(player: Player): number {
        let count = 0;

        // Count all songs in the queue
        if (player.queue && player.queue.tracks) {
            count = player.queue.tracks.length;
        }

        // Add current track if playing; a radio station is not a queued song
        if (player.current && !RadioSession.isActive(player)) {
            count++;
        }

        return count;
    }

    /**
     * Check if user can add more songs to the queue
     * @param bot - Bot instance
     * @param player - Player instance
     * @param userId - User ID to check
     * @param member - Guild member object
     * @param songsToAdd - Number of songs user wants to add (default: 1)
     * @returns Whether they fit, and the limit that decides it
     */
    public static canAddSongs(
        bot: Bot,
        player: Player,
        userId: string,
        member: GuildMember | null,
        songsToAdd: number = 1
    ): QueueLimitState & { canAdd: boolean } {
        const config = bot.config.bot.maxQueuedSongs;
        const userLimit = this.getUserLimit(bot, userId, member, player);
        const userCount = this.countUserSongsInQueue(player, userId);
        const userSlots = userLimit === Infinity ? Infinity : Math.max(0, userLimit - userCount);

        const globalLimit = config.enabled && config.global ? config.global : Infinity;
        const totalCount = this.getTotalQueueSize(player);
        const globalSlots = globalLimit === Infinity ? Infinity : Math.max(0, globalLimit - totalCount);

        const state: QueueLimitState = globalSlots < userSlots
            ? { scope: 'queue', currentCount: totalCount, limit: globalLimit, availableSlots: globalSlots }
            : { scope: 'user', currentCount: userCount, limit: userLimit, availableSlots: userSlots };

        return { ...state, canAdd: state.availableSlots >= songsToAdd };
    }

    /**
     * Calculate how many songs from a playlist can be added
     * @param bot - Bot instance
     * @param player - Player instance
     * @param userId - User ID
     * @param member - Guild member object
     * @param playlistSize - Total number of songs in the playlist
     * @returns Number of songs that can be added and skipped, and the limit that decides it
     */
    public static calculatePlaylistAddition(
        bot: Bot,
        player: Player,
        userId: string,
        member: GuildMember | null,
        playlistSize: number
    ): PlaylistAddition {
        const { scope, currentCount, limit, availableSlots } = this.canAddSongs(bot, player, userId, member, 0);
        const canAddCount = Math.min(playlistSize, availableSlots);

        return {
            scope,
            currentCount,
            limit,
            availableSlots,
            canAddCount,
            willSkipCount: playlistSize - canAddCount,
            limitReached: availableSlots <= 0
        };
    }

    /**
     * Describe why nothing more can be added
     * @param context - Command context, for the language of the guild
     * @param state - Result of a limit check
     */
    public static reachedMessage(context: CommandContext, state: QueueLimitState): string {
        const key = state.scope === 'queue' ? 'commands:ERROR_QUEUE_FULL' : 'commands:ERROR_QUEUE_LIMIT_REACHED';

        return context.t(key, { current: state.currentCount, limit: state.limit });
    }

    /**
     * Describe a playlist that only partly fits
     * @param context - Command context, for the language of the guild
     * @param addition - Result of the playlist calculation, made before the songs were added
     */
    public static partialMessage(context: CommandContext, addition: PlaylistAddition): string {
        const key = addition.scope === 'queue'
            ? 'commands:MESSAGE_PLAYLIST_PARTIAL_QUEUE_FULL'
            : 'commands:MESSAGE_PLAYLIST_PARTIAL';

        return context.t(key, {
            added: addition.canAddCount,
            skipped: addition.willSkipCount,
            current: addition.currentCount + addition.canAddCount,
            limit: addition.limit
        });
    }
}
