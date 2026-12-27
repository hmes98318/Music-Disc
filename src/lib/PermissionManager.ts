import { PermissionFlagsBits } from 'discord.js';
import { DJManager } from './DjManager.js';

import type { GuildMember } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../@types/index.js';

/** Translation key of the error for a user who lacks the admin permission of a command */
export type AdminErrorKey = 'events:ERROR_REQUIRE_BOT_ADMIN' | 'events:ERROR_REQUIRE_ADMIN';

/**
 * Permission utilities for checking user permissions
 */
export class PermissionManager {
    /**
     * Check if a user is a bot admin, one of `bot.admin` in config.js
     */
    public static isBotAdmin(bot: Bot, userId: string): boolean {
        return bot.config.bot.admin.includes(userId);
    }


    /**
     * Check if a user is an admin of the member's server: a bot admin,
     * or a member with the Discord Administrator or Manage Guild permission
     */
    public static isGuildAdmin(bot: Bot, userId: string, member?: GuildMember | null): boolean {
        if (this.isBotAdmin(bot, userId)) {
            return true;
        }

        if (!member?.permissions) {
            return false;
        }

        return member.permissions.has(PermissionFlagsBits.Administrator) ||
               member.permissions.has(PermissionFlagsBits.ManageGuild);
    }


    /**
     * Check the admin permission of a command. A command listed in both admin settings asks for a bot admin.
     *
     * @param names - The names the command is restricted by, for example `playlist` and `playlist.delete`
     * @returns The error to show, or `null` when no admin permission is missing
     */
    public static getAdminError(bot: Bot, names: string[], userId: string, member?: GuildMember | null): AdminErrorKey | null {
        const isListed = (commands: string[]): boolean => names.some((name) => commands.includes(name));

        if (isListed(bot.config.command.botAdminCommand)) {
            return this.isBotAdmin(bot, userId) ? null : 'events:ERROR_REQUIRE_BOT_ADMIN';
        }

        if (isListed(bot.config.command.guildAdminCommand)) {
            return this.isGuildAdmin(bot, userId, member) ? null : 'events:ERROR_REQUIRE_ADMIN';
        }

        return null;
    }


    /**
     * Check if user has DJ command permission using the new DJ system
     */
    public static hasDJCommandPermission(bot: Bot, userId: string, member: GuildMember | null, player?: Player): boolean {
        if (this.isGuildAdmin(bot, userId, member)) {
            return true;
        }

        return DJManager.isDJ(bot, userId, member, player);
    }
}

