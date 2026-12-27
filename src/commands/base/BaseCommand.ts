import type { Client } from 'discord.js';

import type { CommandContext } from './CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../../@types/index.js';


/**
 * Abstract base class for all commands
 * Provides unified command execution
 */
export abstract class BaseCommand {
    /**
     * Get command metadata
     */
    public abstract getMetadata(bot: BaseBot, lng?: string): CommandMetadata;

    /**
     * The subcommand a call names, `null` for none. Permissions are checked against it,
     * so a command that runs a subcommand by default returns that one.
     */
    public getSubcommandName(context: CommandContext): string | null {
        const name = context.isMessage()
            ? context.args[0]?.toLowerCase()
            : context.getInteraction().options.getSubcommand(false);

        return name || null;
    }

    /**
     * Values to suggest while the user types an option declared with `autocomplete`
     */
    public getSuggestions(_bot: Bot, _guildId: string): string[] {
        return [];
    }

    /**
     * Execute command logic (implemented by subclasses)
     * @param bot - Bot instance
     * @param client - Discord client
     * @param context - Unified command context
     */
    protected abstract run(bot: Bot, client: Client, context: CommandContext): Promise<void>;

    /**
     * Unified command execution entry point
     * Handles permissions, error handling, and delegates to run()
     */
    public async execute(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        try {
            // Send typing indicator if enabled
            const metadata = this.getMetadata(bot);
            if (metadata.sendTyping) {
                await context.sendTyping();
            }

            // Execute command logic
            await this.run(bot, client, context);
        } catch (error) {
            bot.logger.child('Command').error('Command failed', error, { command: this.getMetadata(bot).name });

            try {
                await context.replyError(bot, context.t('events:ERROR_COMMAND_EXECUTION'));
            } catch (replyError) {
                bot.logger.child('Command').error('Failed to send the error message', replyError);
            }
        }
    }
}
