import { ApplicationCommandOptionType } from 'discord.js';

import { cst } from './../utils/constants.js';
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
            bot.logger.log( bot.shardId, `-> loading Commands ......`);

            // Create command registry
            const registry = new CommandRegistry();

            // Register all commands
            registerAllCommands(registry, bot);

            // Remove disabled commands before anything else looks them up
            bot.config.command.disableCommand = bot.config.command.disableCommand.filter((commandName) => {
                const removed = registry.unregister(commandName);
                if (!removed) {
                    bot.logger.log( bot.shardId, `Disabled command not found: ${commandName}`);
                }
                return removed;
            });

            // Assign registry to client
            client.commands = registry;

            // Log registered commands
            const commandNames = registry.getAllNames();
            bot.logger.log( bot.shardId, `+--------------------------------+`);
            for (const commandName of commandNames) {
                bot.logger.log( bot.shardId, `| Loaded Command ${commandName.padEnd(15, ' ')} |`);
            }
            bot.logger.log( bot.shardId, `+--------------------------------+`);
            bot.logger.log( bot.shardId, `${cst.color.grey}-- loading Commands finished --${cst.color.white}`);

            // Validate admin commands
            bot.config.command.adminCommand = bot.config.command.adminCommand.filter((commandName) => {
                const exists = isKnownPermissionTarget(registry, bot, commandName);
                if (!exists) {
                    bot.logger.log( bot.shardId, `Admin command not found: ${commandName}`);
                }
                return exists;
            });

            // Validate DJ commands
            bot.config.command.djCommand = bot.config.command.djCommand.filter((commandName) => {
                const exists = isKnownPermissionTarget(registry, bot, commandName);
                if (!exists) {
                    bot.logger.log( bot.shardId, `DJ command not found: ${commandName}`);
                }
                return exists;
            });

            // Log configuration
            if (bot.config.command.disableCommand.length > 0) {
                bot.logger.log( bot.shardId, `Disabled commands: ${bot.config.command.disableCommand.join(', ')}`);
            } else {
                bot.logger.log( bot.shardId, `Disabled commands: NOT SET`);
            }

            if (bot.config.command.adminCommand.length > 0) {
                bot.logger.log( bot.shardId, `Admin commands: ${bot.config.command.adminCommand.join(', ')}`);
            } else {
                bot.logger.log( bot.shardId, `Admin commands: NOT SET`);
            }

            if (bot.config.command.djCommand.length > 0) {
                bot.logger.log( bot.shardId, `DJ commands: ${bot.config.command.djCommand.join(', ')}`);
            } else {
                bot.logger.log( bot.shardId, `DJ commands: NOT SET`);
            }

            resolve();
        } catch (error) {
            reject(error);
        }
    });
};

export { loadCommands };