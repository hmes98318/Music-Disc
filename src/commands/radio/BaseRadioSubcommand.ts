import { BaseSubcommand } from '../base/BaseSubcommand.js';

import type { RadioStationManager } from '../../lib/RadioStationManager.js';
import type { SubcommandContext } from '../base/BaseSubcommand.js';
import type { CommandContext } from '../base/CommandContext.js';


/**
 * Supported radio subcommand names
 */
export type RadioSubcommandName =
    | 'add'
    | 'import'
    | 'list'
    | 'play'
    | 'remove';

/**
 * Dependencies shared by radio subcommand executions
 */
export interface RadioSubcommandContext extends SubcommandContext {
    radioStationManager: RadioStationManager;
}

/**
 * Base contract and shared argument parsing for radio subcommands
 */
export abstract class BaseRadioSubcommand extends BaseSubcommand<RadioSubcommandContext> {
    public abstract override readonly name: RadioSubcommandName;

    /**
     * Read a station name from message arguments (everything after the subcommand)
     * or the slash command `name` option
     */
    protected getStationName(command: CommandContext): string {
        const value = command.isMessage()
            ? command.args.slice(1).join(' ')
            : command.getStringOption('name');
        return value?.trim() ?? '';
    }

    /**
     * Read the station name and stream URL used by `add`.
     * In a text command the last argument is the URL and the name may contain spaces.
     */
    protected getNameAndUrl(command: CommandContext): { name: string; url: string } | null {
        if (command.isInteraction()) {
            const name = command.getStringOption('name')?.trim();
            const url = command.getStringOption('url')?.trim();
            return name && url ? { name, url } : null;
        }

        const url = command.args.at(-1)?.trim();
        const name = command.args.slice(1, -1).join(' ').trim();
        return name && url ? { name, url } : null;
    }
}
