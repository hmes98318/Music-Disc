import { BaseCommand } from './BaseCommand.js';
import { CommandValidator } from '../../events/discord/base/CommandValidator.js';
import { PermissionManager } from '../../lib/PermissionManager.js';

import type { Client } from 'discord.js';
import type { BaseSubcommand, SubcommandContext } from './BaseSubcommand.js';
import type { CommandContext } from './CommandContext.js';
import type { Bot } from '../../@types/index.js';


/**
 * Base class for commands made of subcommands (`/playlist save`, `/radio play`).
 * Resolves the subcommand and enforces its declared permission and voice channel
 * requirement, so subcommands only contain their own logic.
 */
export abstract class BaseGroupCommand<TContext extends SubcommandContext = SubcommandContext> extends BaseCommand {
    /** Subcommands of the group */
    protected abstract readonly subcommands: BaseSubcommand<TContext>[];

    /** i18n key of the reply for an unknown subcommand name */
    protected abstract readonly unknownSubcommandKey: string;

    /** Subcommand used when none is given */
    protected abstract readonly defaultSubcommand: string;

    /**
     * Check that the group is usable and build the context passed to subcommands.
     * Replies with the reason and returns `null` when it is not (disabled, service missing).
     */
    protected abstract createSubcommandContext(
        bot: Bot,
        client: Client,
        command: CommandContext,
    ): Promise<TContext | null>;

    /**
     * Resolve the subcommand, run its checks, then execute it
     */
    protected async run(
        bot: Bot,
        client: Client,
        command: CommandContext,
    ): Promise<void> {
        const context = await this.createSubcommandContext(bot, client, command);
        if (!context) return;

        const name = this.getSubcommandName(command);
        const subcommand = this.subcommands.find((candidate) => candidate.name === name);
        if (!subcommand) {
            await command.replyEphemeralError(bot, command.t(this.unknownSubcommandKey));
            return;
        }

        if (!await this.checkPermission(context, subcommand)) return;
        if (!await this.checkVoiceChannel(context, subcommand)) return;

        await subcommand.execute(context);
    }

    /**
     * Read the subcommand name from either command source
     */
    private getSubcommandName(command: CommandContext): string {
        const name = command.isMessage()
            ? command.args[0]?.toLowerCase()
            : command.getInteraction().options.getSubcommand(false);

        return name || this.defaultSubcommand;
    }

    /**
     * Enforce the DJ requirement of a subcommand
     *
     * @returns `false` after replying when the user lacks the permission
     */
    private async checkPermission(
        { bot, client, command }: TContext,
        subcommand: BaseSubcommand<TContext>,
    ): Promise<boolean> {
        if (subcommand.permission !== 'dj') return true;

        const player = client.lavashark.getPlayer(command.guildId!);
        if (PermissionManager.hasDJCommandPermission(bot, command.user.id, command.member, player ?? undefined)) {
            return true;
        }

        await command.replyEphemeralError(bot, command.t('events:ERROR_REQUIRE_DJ'));
        return false;
    }

    /**
     * Enforce the voice channel requirement of a subcommand
     *
     * @returns `false` after replying when the user is not in a usable voice channel
     */
    private async checkVoiceChannel(
        { bot, client, command }: TContext,
        subcommand: BaseSubcommand<TContext>,
    ): Promise<boolean> {
        if (!subcommand.requiresVoiceChannel) return true;

        const error = await CommandValidator.findVoiceChannelError(
            bot,
            client,
            command.member!,
            command.guildId!,
        );
        if (!error) return true;

        await command.replyEphemeralError(bot, command.t(error.key, error.options));
        return false;
    }
}
