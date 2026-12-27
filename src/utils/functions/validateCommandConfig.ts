import { ApplicationCommandOptionType } from 'discord.js';

import type { CommandRegistry } from '../../commands/base/CommandRegistry.js';
import type { BaseBot, CommandConfig } from '../../@types/index.js';


/** The commands `requesterOnly` and `requesterDjBypass` can restrict */
const REQUESTER_COMMANDS = ['skip', 'seek', 'pause'];

/**
 * An entry of the `command` settings that names no command the setting can act on
 */
export interface CommandConfigError {
    setting: keyof CommandConfig;
    entry: string;
    reason: string;
}

/** Tell why a setting cannot act on an entry, `null` when it can */
const findProblem = (registry: CommandRegistry, bot: BaseBot, setting: keyof CommandConfig, entry: string): string | null => {
    const [name = '', ...subcommands] = String(entry).split('.');
    const command = registry.get(name);
    if (!command) return 'unknown command';

    const metadata = command.getMetadata(bot);
    if (name !== metadata.name) return `not a command name, use "${metadata.name}"`;

    if (setting === 'requesterOnly' || setting === 'requesterDjBypass') {
        return REQUESTER_COMMANDS.includes(entry) ? null : `only ${REQUESTER_COMMANDS.join(', ')} can be listed`;
    }

    if (subcommands.length === 0) return null;
    if (setting === 'disableCommand') return 'a subcommand cannot be turned off';

    const known = subcommands.length === 1 && (metadata.options ?? []).some((option) =>
        option.type === ApplicationCommandOptionType.Subcommand && option.name === subcommands[0]);

    return known ? null : 'unknown subcommand';
};

/**
 * Check the `command` settings. Only the names of commands count, not their aliases, and
 * the permission settings also take `command.subcommand`. An entry listed in several permission
 * settings stays only in the one that asks for the most: `botAdminCommand`, `guildAdminCommand`, `djCommand`.
 *
 * @param config - The `command` settings, left as they are
 * @param registry - Registry of every command, the disabled ones included: restricting a disabled
 *                   command is fine, its buttons in the control panel still follow the restriction
 * @param bot - Bot instance
 * @returns The settings without the wrong entries, and what was wrong with each of them
 */
export function validateCommandConfig(
    config: CommandConfig,
    registry: CommandRegistry,
    bot: BaseBot
): { config: CommandConfig; errors: CommandConfigError[] } {
    const errors: CommandConfigError[] = [];

    const validate = (setting: keyof CommandConfig): string[] => config[setting].filter((entry) => {
        const reason = findProblem(registry, bot, setting, entry);
        if (reason) errors.push({ setting, entry, reason });
        return reason === null;
    });

    // Where each restricted entry is listed, filled from the setting that asks for the most downwards
    const restricted = new Map<string, keyof CommandConfig>();
    const validatePermission = (setting: keyof CommandConfig): string[] => validate(setting).filter((entry) => {
        const higher = restricted.get(entry);
        if (higher && higher !== setting) {
            errors.push({ setting, entry, reason: `already listed in ${higher}` });
            return false;
        }
        restricted.set(entry, setting);
        return true;
    });

    return {
        config: {
            disableCommand: validate('disableCommand'),
            botAdminCommand: validatePermission('botAdminCommand'),
            guildAdminCommand: validatePermission('guildAdminCommand'),
            djCommand: validatePermission('djCommand'),
            requesterOnly: validate('requesterOnly'),
            requesterDjBypass: validate('requesterDjBypass')
        },
        errors
    };
}
