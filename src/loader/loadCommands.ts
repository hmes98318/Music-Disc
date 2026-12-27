import { CommandRegistry } from '../commands/base/CommandRegistry.js';
import { registerAllCommands } from '../commands/index.js';
import { validateCommandConfig } from '../utils/functions/validateCommandConfig.js';

import type { Client } from 'discord.js';
import type { Bot } from './../@types/index.js';


const loadCommands = (bot: Bot, client: Client) => {
    return new Promise<void>(async (resolve, reject) => {
        try {
            const log = bot.logger.child('Loader');

            // Create command registry
            const registry = new CommandRegistry();

            // Register all commands
            registerAllCommands(registry, bot);

            // Check the command settings while every command is still registered, and drop the wrong entries
            const { config, errors } = validateCommandConfig(bot.config.command, registry, bot);
            for (const { setting, entry, reason } of errors) {
                log.error('Wrong command in the config, ignored', undefined, { setting: `command.${setting}`, command: entry, reason });
            }
            bot.config.command = config;

            // Remove disabled commands before anything else looks them up
            config.disableCommand.forEach((commandName) => registry.unregister(commandName));

            // Assign registry to client
            client.commands = registry;

            const commandNames = registry.getAllNames();
            log.info('Loaded commands', { count: commandNames.length });
            log.debug('Command names', { commands: commandNames.join(', ') });

            log.info('Command permissions', {
                disabled: bot.config.command.disableCommand.join(', '),
                botAdmin: bot.config.command.botAdminCommand.join(', '),
                guildAdmin: bot.config.command.guildAdminCommand.join(', '),
                dj: bot.config.command.djCommand.join(', ')
            });

            resolve();
        } catch (error) {
            reject(error);
        }
    });
};

export { loadCommands };