import { DiscordEventRegistry } from '../events/discord/base/DiscordEventRegistry.js';
import { registerAllDiscordEvents } from '../events/discord/index.js';

import type { Client } from 'discord.js';
import type { Bot } from '../@types/index.js';


const loadDiscordEvents = async (bot: Bot, client: Client): Promise<void> => {
    const log = bot.logger.child('Loader');

    // Create event registry
    const registry = new DiscordEventRegistry();

    // Register all events
    registerAllDiscordEvents(registry, bot);

    // Get all events and register listeners
    const events = registry.getAll();

    for (const event of events) {
        // Register event listener
        // Not every event name is in `ClientEvents`, so listen by its string value
        const name: string = event.getEventName();
        client.on(name, event.execute.bind(event, bot, client));
    }

    log.info('Loaded Discord events', { count: events.length });
    log.debug('Discord event names', { events: events.map((event) => event.getEventName()).join(', ') });
};

export { loadDiscordEvents };