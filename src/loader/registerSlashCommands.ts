import { REST, Routes } from 'discord.js';

import { CommandRegistry } from '../commands/base/CommandRegistry.js';
import { registerAllCommands } from '../commands/index.js';
import { buildSlashCommandsWithLocalizations } from '../utils/buildSlashCommandLocalizations.js';
import { validateCommandConfig } from '../utils/functions/validateCommandConfig.js';

import type { RESTGetCurrentApplicationResult } from 'discord.js';
import type { BaseBot } from '../@types/index.js';


/**
 * Register the slash commands with Discord. They are global, so the controller does it once for all shards.
 * A failure is logged and the bot runs on with the commands Discord already has.
 */
const registerSlashCommands = async (bot: BaseBot, token: string) => {
    const log = bot.logger.child('Loader');

    if (!bot.config.bot.slashCommand) {
        log.info('Slash commands are disabled');
        return;
    }

    try {
        const registry = new CommandRegistry();
        registerAllCommands(registry, bot);
        // The shards report the entries of the config that are wrong
        const { config } = validateCommandConfig(bot.config.command, registry, bot);
        config.disableCommand.forEach((name) => registry.unregister(name));

        const body = buildSlashCommandsWithLocalizations(registry.getAll(), bot);
        const rest = new REST().setToken(token);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the documented response of this route
        const application = await rest.get(Routes.currentApplication()) as RESTGetCurrentApplicationResult;

        log.info('Registering the slash commands');
        await rest.put(Routes.applicationCommands(application.id), { body });
        log.info('Slash commands registered', { count: body.length });
    } catch (error) {
        log.error('Failed to register the slash commands', error);
    }
};

export { registerSlashCommands };
