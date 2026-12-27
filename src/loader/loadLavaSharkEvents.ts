import { LavaSharkEventRegistry } from '../events/lavashark/base/LavaSharkEventRegistry.js';
import { registerAllLavaSharkEvents } from '../events/lavashark/index.js';

import type { Client } from 'discord.js';
import type { Bot } from '../@types/index.js';


/**
 * Load and register all LavaShark events
 * Uses the registry pattern to manage event handlers
 * 
 * @param bot Bot instance
 * @param client Discord client instance
 */
const loadLavaSharkEvents = (bot: Bot, client: Client): Promise<void> => {
    return new Promise<void>((resolve, reject) => {
        try {
            const log = bot.logger.child('Loader');

            // Create registry and register all events
            const registry = new LavaSharkEventRegistry();
            registerAllLavaSharkEvents(registry, bot);

            // Get all events and register listeners
            const events = registry.getAll();

            // Register each event with LavaShark
            for (const event of events) {
                // Bind the event handler to LavaShark
                client.lavashark.on(event.getEventName(), event.execute.bind(event, bot, client));
            }

            log.info('Loaded LavaShark events', { count: events.length });
            log.debug('LavaShark event names', { events: events.map((event) => event.getEventName()).join(', ') });

            resolve();
        } catch (error) {
            bot.logger.child('Loader').error('Failed to load the LavaShark events', error);
            reject(error);
        }
    });
};

export { loadLavaSharkEvents };
