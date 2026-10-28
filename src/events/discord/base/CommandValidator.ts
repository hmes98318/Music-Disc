import { Message, ChatInputCommandInteraction, MessageFlags } from 'discord.js';

import { embeds } from '../../../embeds/index.js';
import { PermissionManager } from '../../../lib/PermissionManager.js';

import type { Client, GuildMember, RepliableInteraction } from 'discord.js';
import type { Bot } from '../../../@types/index.js';
import type { BaseCommand } from '../../../commands/base/BaseCommand.js';


/**
 * Validation result for command execution
 */
export interface ValidationResult {
    valid: boolean;
    errorSent?: boolean;
}

/**
 * A violated voice channel rule, as an i18n key with its interpolation options
 */
export interface VoiceChannelError {
    key: string;
    options?: Record<string, string>;
}

/**
 * Command validator for shared validation logic between message and interaction commands
 */
export class CommandValidator {
    /**
     * Get the command names accepted by permission configuration.
     */
    private static getPermissionCommandNames(
        bot: Bot,
        source: Message | ChatInputCommandInteraction,
        commandName: string,
    ): string[] {
        const subcommand = source instanceof ChatInputCommandInteraction
            ? source.options.getSubcommand(false)
            : source.content
                .slice(bot.config.bot.prefix.length)
                .trim()
                .split(/ +/g)[1]?.toLowerCase() ?? null;

        return subcommand
            ? [commandName, `${commandName}.${subcommand}`]
            : [commandName];
    }

    /**
     * Validate if command should be executed in specified message channel
     */
    public static async validateMessageChannel(
        bot: Bot,
        _client: Client,
        source: Message | ChatInputCommandInteraction,
        channelId: string
    ): Promise<ValidationResult> {
        if (bot.config.bot.specifyMessageChannel && bot.config.bot.specifyMessageChannel !== channelId) {
            const username = source instanceof Message ? source.author.username : source.user.username;
            const content = source instanceof Message ? source.content : `/${source.commandName}`;
            const lng = bot.guildLanguageManager?.get(source.guildId!);

            await source.reply({
                embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:MESSAGE_SPECIFIC_CHANNEL_WARN', {
                    channelId: bot.config.bot.specifyMessageChannel,
                    lng
                }))],
                allowedMentions: { repliedUser: false }
            }).catch((error) => {
                bot.logger.child('Command').error('Failed to reply', error, { command: content.split(' ')[0], user: username });
            });

            return { valid: false, errorSent: true };
        }

        return { valid: true };
    }

    /**
     * Refuse the request while maintenance mode is on.
     * Covers text and slash commands as well as button and select menu interactions.
     */
    public static async validateMaintenance(
        bot: Bot,
        source: Message | RepliableInteraction,
        guildId: string
    ): Promise<ValidationResult> {
        if (!bot.maintenanceManager?.isEnabled()) {
            return { valid: true };
        }

        const lng = bot.guildLanguageManager?.get(guildId);
        const embed = embeds.textErrorMsg(bot, bot.i18n.t('events:MAINTENANCE_MODE_ACTIVE', { lng }));
        const reply = source instanceof Message
            ? source.reply({ embeds: [embed], allowedMentions: { repliedUser: false } })
            : source.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

        await reply.catch((error) => {
            bot.logger.child('Command').error('Failed to reply during maintenance', error);
        });

        return { valid: false, errorSent: true };
    }

    /**
     * Validate if user has admin permission for admin commands
     */
    public static async validateAdminPermission(
        bot: Bot,
        _client: Client,
        source: Message | ChatInputCommandInteraction,
        command: BaseCommand,
        userId: string
    ): Promise<ValidationResult> {
        const metadata = command.getMetadata(bot);
        const permissionNames = this.getPermissionCommandNames(
            bot,
            source,
            metadata.name,
        );

        if (permissionNames.some((name) =>
            bot.config.command.adminCommand.includes(name))) {
            const member = source.member as GuildMember | null;
            if (!PermissionManager.isAdmin(bot, userId, member)) {
                const username = source instanceof Message ? source.author.username : source.user.username;
                const content = source instanceof Message ? source.content : `/${source.commandName}`;
                const lng = bot.guildLanguageManager?.get(source.guildId!);

                await source.reply({
                    embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_REQUIRE_ADMIN', { lng }))],
                    allowedMentions: { repliedUser: false }
                }).catch((error) => {
                    bot.logger.child('Command').error('Failed to reply', error, { command: content.split(' ')[0], user: username });
                });

                return { valid: false, errorSent: true };
            }
        }

        return { valid: true };
    }


    /**
     * Validate if user has DJ permission for DJ commands
     */
    public static async validateDJPermission(
        bot: Bot,
        client: Client,
        source: Message | ChatInputCommandInteraction,
        command: BaseCommand,
        userId: string,
        member: GuildMember,
        guildId: string
    ): Promise<ValidationResult> {
        const metadata = command.getMetadata(bot);
        const permissionNames = this.getPermissionCommandNames(
            bot,
            source,
            metadata.name,
        );

        if (permissionNames.some((name) =>
            bot.config.command.djCommand.includes(name))) {
            const player = client.lavashark.getPlayer(guildId);

            if (!PermissionManager.hasDJCommandPermission(bot, userId, member, player || undefined)) {
                const username = source instanceof Message ? source.author.username : source.user.username;
                const content = source instanceof Message ? source.content : `/${source.commandName}`;
                const lng = bot.guildLanguageManager?.get(source.guildId!);

                await source.reply({
                    embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_REQUIRE_DJ', { lng }))],
                    allowedMentions: { repliedUser: false }
                }).catch((error) => {
                    bot.logger.child('Command').error('Failed to reply', error, { command: content.split(' ')[0], user: username });
                });

                return { valid: false, errorSent: true };
            }
        }

        return { valid: true };
    }

    /**
     * Validate voice channel requirements
     */
    public static async validateVoiceChannel(
        bot: Bot,
        client: Client,
        source: Message | ChatInputCommandInteraction,
        command: BaseCommand,
        member: GuildMember,
        guildId: string
    ): Promise<ValidationResult> {
        const metadata = command.getMetadata(bot);

        if (!metadata.voiceChannel) {
            return { valid: true };
        }

        const error = await this.findVoiceChannelError(bot, client, member, guildId);
        if (!error) {
            return { valid: true };
        }

        const username = source instanceof Message ? source.author.username : source.user.username;
        const content = source instanceof Message ? source.content : `/${source.commandName}`;
        const lng = bot.guildLanguageManager?.get(source.guildId!);

        await source.reply({
            embeds: [embeds.textErrorMsg(bot, bot.i18n.t(error.key, { ...error.options, lng }))],
            allowedMentions: { repliedUser: false }
        }).catch((replyError) => {
            bot.logger.child('Command').error('Failed to reply', replyError, { command: content.split(' ')[0], user: username });
        });

        return { valid: false, errorSent: true };
    }

    /**
     * Find the first voice channel rule the member breaks:
     * not in a voice channel, outside the specified channel, or not in the bot's channel.
     * Shared with commands that need the check for a single subcommand.
     *
     * @returns The i18n key (and options) describing the violation, or `null` when the member passes
     */
    public static async findVoiceChannelError(
        bot: Bot,
        client: Client,
        member: GuildMember,
        guildId: string
    ): Promise<VoiceChannelError | null> {
        const voiceChannel = member.voice.channel;

        if (!voiceChannel) {
            return { key: 'events:ERROR_NOT_IN_VOICE_CHANNEL' };
        }

        if (bot.config.bot.specifyVoiceChannel && voiceChannel.id !== bot.config.bot.specifyVoiceChannel) {
            return {
                key: 'events:ERRPR_NOT_IN_SPECIFIC_VOICE_CHANNEL',
                options: { channelId: bot.config.bot.specifyVoiceChannel }
            };
        }

        const guild = await client.guilds.fetch(guildId);
        if (guild.members.me?.voice.channel && voiceChannel.id !== guild.members.me.voice.channelId) {
            return { key: 'events:ERROR_NOT_IN_SAME_VOICE_CHANNEL' };
        }

        return null;
    }

    /**
     * Ensure guild and member data is in cache
     */
    public static async ensureGuildCache(
        bot: Bot,
        client: Client,
        source: Message | ChatInputCommandInteraction,
        guildId: string,
        userId: string
    ): Promise<ValidationResult> {
        let guild;
        const lng = bot.guildLanguageManager?.get(source.guildId!);

        // Ensure guild data is in cache
        try {
            guild = await client.guilds.fetch(guildId);
        } catch (error) {
            bot.logger.child('Command').error('Failed to fetch the server', error, { guildId });
            await source.reply({
                embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_GET_GUILD_DATA_CACHE', { lng }))],
                allowedMentions: { repliedUser: false }
            });
            return { valid: false, errorSent: true };
        }

        // Ensure member is in cache
        try {
            await guild.members.fetch(userId);
        } catch (error) {
            bot.logger.child('Command').error('Failed to fetch the member', error, { userId });
            await source.reply({
                embeds: [embeds.textErrorMsg(bot, bot.i18n.t('events:ERROR_GET_GUILD_DATA_CACHE', { lng }))],
                allowedMentions: { repliedUser: false }
            });
            return { valid: false, errorSent: true };
        }

        return { valid: true };
    }
}
