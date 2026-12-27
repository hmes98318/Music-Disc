import { ChatInputCommandInteraction, Message, MessageFlags } from 'discord.js';
import { embeds } from '../../embeds/index.js';

import type {
    BaseMessageOptions,
    EmbedBuilder,
    Guild,
    GuildMember,
    GuildTextBasedChannel,
    User
} from 'discord.js';
import type { TOptions } from 'i18next';
import type { Bot, GuildCommandInteraction, GuildCommandSource, GuildMessage } from '../../@types/index.js';


/**
 * Unified command context that abstracts Message and Interaction differences
 */
export class CommandContext {
    public readonly bot: Bot;
    readonly #source: GuildCommandSource;
    #args: string[];

    constructor(bot: Bot, source: GuildCommandSource, args: string[] = []) {
        this.bot = bot;
        this.#source = source;
        this.#args = args;
    }

    /**
     * Check if source is a Message (text command)
     */
    public isMessage(): boolean {
        return this.#source instanceof Message;
    }

    /**
     * Check if source is an Interaction (slash command)
     */
    public isInteraction(): boolean {
        return this.#source instanceof ChatInputCommandInteraction;
    }

    /**
     * Get the underlying Message (for text commands)
     * Should only be called after checking isMessage()
     * @throws Error if source is not a Message
     */
    public getMessage(): GuildMessage {
        if (this.#source instanceof Message) {
            return this.#source;
        }

        throw new Error('Source is not a Message. Check isMessage() before calling getMessage()');
    }

    /**
     * Get the underlying Interaction (for slash commands)
     * Should only be called after checking isInteraction()
     * @throws Error if source is not an Interaction
     */
    public getInteraction(): GuildCommandInteraction {
        if (this.#source instanceof ChatInputCommandInteraction) {
            return this.#source;
        }

        throw new Error('Source is not an Interaction. Check isInteraction() before calling getInteraction()');
    }

    /**
     * Get command arguments
     */
    public get args(): string[] {
        return this.#args;
    }

    /**
     * Get the user who invoked the command
     */
    public get user(): User {
        return this.#source instanceof Message
            ? this.#source.author
            : this.#source.user;
    }

    /**
     * Get the guild where command was invoked
     */
    public get guild(): Guild {
        return this.#source.guild;
    }

    /**
     * Get the guild member who invoked the command
     */
    public get member(): GuildMember {
        return this.#source.member;
    }

    /**
     * Get the channel where command was invoked.
     * `null` when the channel of a slash command is not cached.
     */
    public get channel(): GuildTextBasedChannel | null {
        return this.#source.channel;
    }

    /**
     * Get the id of the channel where command was invoked
     */
    public get channelId(): string {
        return this.#source.channelId;
    }

    /**
     * Get creation timestamp
     */
    public get createdTimestamp(): number {
        return this.#source.createdTimestamp;
    }

    /**
     * Get guild ID
     */
    public get guildId(): string {
        return this.#source.guildId;
    }

    /**
     * Get the language for the current guild
     */
    public get language(): string {
        return this.bot.guildLanguageManager.get(this.guildId) || this.bot.config.bot.i18n.defaultLocale;
    }

    /**
     * Translate a key using the guild's language
     */
    public t(key: string, options?: TOptions): string {
        return this.bot.i18n.t(key, { ...options, lng: this.language });
    }

    /**
     * Send typing indicator
     */
    public async sendTyping(): Promise<void> {
        // Slash commands don't need typing indicator (already deferred)
        if (this.#source instanceof Message && 'sendTyping' in this.#source.channel) {
            await this.#source.channel.sendTyping();
        }
    }

    /**
     * Reply to the command (works for both Message and Interaction)
     */
    public async reply(options: {
        embeds?: EmbedBuilder[];
        content?: string;
        components?: BaseMessageOptions['components'];
        allowedMentions?: { repliedUser: boolean };
    }): Promise<Message<true>> {
        const replyOptions = {
            ...options,
            allowedMentions: options.allowedMentions ?? { repliedUser: false }
        };

        const source = this.#source;

        return source instanceof Message
            ? await source.reply(replyOptions)
            : await source.editReply(replyOptions);
    }

    /**
     * Reply with a success message
     */
    public async replySuccess(bot: Bot, message: string): Promise<Message<true>> {
        return await this.reply({
            embeds: [embeds.textSuccessMsg(bot, message)]
        });
    }

    /**
     * Reply with an error message
     */
    public async replyError(bot: Bot, message: string): Promise<Message<true>> {
        return await this.reply({
            embeds: [embeds.textErrorMsg(bot, message)]
        });
    }

    /**
     * Reply with an ephemeral error message (for slash commands, denial/negation messages)
     * Falls back to regular reply for text commands (cannot be ephemeral)
     */
    public async replyEphemeralError(bot: Bot, message: string): Promise<void> {
        if (this.isInteraction()) {
            const interaction = this.getInteraction();
            try { await interaction.deleteReply(); } catch (_) { /* ignore */ }
            await interaction.followUp({
                flags: MessageFlags.Ephemeral,
                embeds: [embeds.textErrorMsg(bot, message)]
            });
        } else {
            await this.replyError(bot, message);
        }
    }

    /**
     * Reply with a warning message
     */
    public async replyWarning(bot: Bot, message: string): Promise<Message<true>> {
        return await this.reply({
            embeds: [embeds.textWarningMsg(bot, message)]
        });
    }

    /**
     * Reply with a text message
     */
    public async replyText(bot: Bot, message: string): Promise<Message<true>> {
        return await this.reply({
            embeds: [embeds.textMsg(bot, message)]
        });
    }

    /**
     * React to the message (only works for text commands)
     */
    public async react(emoji: string): Promise<void> {
        if (this.#source instanceof Message) {
            await this.#source.react(emoji);
        }
    }

    /**
     * Get integer option from slash command
     */
    public getIntegerOption(name: string): number | null {
        return this.#source instanceof ChatInputCommandInteraction
            ? this.#source.options.getInteger(name)
            : null;
    }

    /**
     * Get string option from slash command
     */
    public getStringOption(name: string): string | null {
        return this.#source instanceof ChatInputCommandInteraction
            ? this.#source.options.getString(name)
            : null;
    }

    /**
     * Get boolean option from slash command
     */
    public getBooleanOption(name: string): boolean | null {
        return this.#source instanceof ChatInputCommandInteraction
            ? this.#source.options.getBoolean(name)
            : null;
    }
}
