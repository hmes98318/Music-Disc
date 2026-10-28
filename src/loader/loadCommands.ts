import { ApplicationCommandOptionType } from 'discord.js';

import { CommandRegistry } from '../commands/base/CommandRegistry.js';
import { registerAllCommands } from '../commands/index.js';

import type { Client } from 'discord.js';
import type { Bot } from './../@types/index.js';


/**
 * Check a permission entry: `command`, or `command.subcommand` for one subcommand of a command
 */
const isKnownPermissionTarget = (registry: CommandRegistry, bot: Bot, entry: string): boolean => {
    const separator = entry.indexOf('.');
    const commandName = separator === -1 ? entry : entry.slice(0, separator);
    const command = registry.get(commandName);

    if (!command) return false;
    if (separator === -1) return true;

    const subcommandName = entry.slice(separator + 1);
    return (command.getMetadata(bot).options ?? []).some((option) =>
        option.type === ApplicationCommandOptionType.Subcommand && option.name === subcommandName);
};

const loadCommands = (bot: Bot, client: Client) => {
    return new Promise<void>(async (resolve, reject) => {
        try {
            const log = bot.logger.child('Loader');

            // Create command registry
            const registry = new CommandRegistry();

            // Register all commands
            registerAllCommands(registry, bot);

            // Remove disabled commands before anything else looks them up
            bot.config.command.disableCommand = bot.config.command.disableCommand.filter((commandName) => {
                const removed = registry.unregister(commandName);
                if (!removed) {
                    log.warn('Disabled command not found', { command: commandName });
                }
                return removed;
            });

            // Assign registry to client
            client.commands = registry;

            const commandNames = registry.getAllNames();
            log.info('Loaded commands', { count: commandNames.length });
            log.debug('Command names', { commands: commandNames.join(', ') });

            // Validate admin commands
            bot.config.command.adminCommand = bot.config.command.adminCommand.filter((commandName) => {
                const exists = isKnownPermissionTarget(registry, bot, commandName);
                if (!exists) {
                    log.warn('Admin command not found', { command: commandName });
                }
                return exists;
            });

            // Validate DJ commands
            bot.config.command.djCommand = bot.config.command.djCommand.filter((commandName) => {
                const exists = isKnownPermissionTarget(registry, bot, commandName);
                if (!exists) {
                    log.warn('DJ command not found', { command: commandName });
                }
                return exists;
            });

            log.info('Command permissions', {
                disabled: bot.config.command.disableCommand.join(', '),
                admin: bot.config.command.adminCommand.join(', '),
                dj: bot.config.command.djCommand.join(', ')
            });

            resolve();
        } catch (error) {
            reject(error);
        }
    });
};

export { loadCommands };