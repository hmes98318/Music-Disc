import type { Client } from 'discord.js';
import type { CommandContext } from './CommandContext.js';
import type { Bot } from '../../@types/index.js';


/**
 * Who may run a subcommand.
 * `dj` requires a DJ or an admin, on top of the `djCommand` and `adminCommand` config lists.
 */
export type SubcommandPermission = 'none' | 'dj';

/**
 * Dependencies shared by every subcommand execution.
 * Command groups extend it with the services their subcommands need.
 */
export interface SubcommandContext {
    bot: Bot;
    client: Client;
    command: CommandContext;
}

/**
 * Base contract for one subcommand of a {@link BaseGroupCommand}
 */
export abstract class BaseSubcommand<TContext extends SubcommandContext = SubcommandContext> {
    /** Name typed after the command, and the slash command subcommand name */
    public abstract readonly name: string;

    /** Who may run the subcommand. Checked by the group before `execute`. */
    public readonly permission: SubcommandPermission = 'none';

    /** The user must be in a usable voice channel. Checked by the group before `execute`. */
    public readonly requiresVoiceChannel: boolean = false;

    /**
     * Execute the subcommand
     */
    public abstract execute(context: TContext): Promise<void>;
}
