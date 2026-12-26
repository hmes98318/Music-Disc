import { BaseSubcommand } from '../base/BaseSubcommand.js';

import type { RadioStationManager } from '../../lib/RadioStationManager.js';
import type { SubcommandContext } from '../base/BaseSubcommand.js';
import type { CommandContext } from '../base/CommandContext.js';


const SAMPLE_STATION_COUNT = 10;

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
     * Reply that no saved station matches, with some saved names when there are any
     * @param context - Radio subcommand context
     * @param query - Station name the user asked for
     */
    protected async replyStationNotFound(context: RadioSubcommandContext, query: string): Promise<void> {
        const { bot, command, radioStationManager } = context;
        const samples = radioStationManager.list(command.guild!.id)
            .slice(0, SAMPLE_STATION_COUNT)
            .map((station) => `\`${station.name}\``)
            .join(', ');

        await command.replyEphemeralError(bot, samples
            ? command.t('commands:ERROR_RADIO_NO_MATCH', { query, samples })
            : command.t('commands:ERROR_RADIO_NO_STATIONS'));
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
