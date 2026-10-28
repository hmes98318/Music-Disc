import { ChannelType, Events } from 'discord.js';

import { BaseDiscordEvent } from './base/BaseDiscordEvent.js';
import { getSysInfo } from '../../utils/functions/getSysInfo.js';
import { setBotPresence } from '../../utils/functions/setBotPresence.js';
import { setIdleVoiceStatus } from '../../utils/functions/setVoiceStatus.js';

import { buildSlashCommandsWithLocalizations } from '../../utils/buildSlashCommandLocalizations.js';

import type { Client } from 'discord.js';
import type { Bot } from '../../@types/index.js';


/**
 * ClientReady event handler
 * Handles bot initialization after successful Discord connection
 */
export class ClientReadyEvent extends BaseDiscordEvent<Events.ClientReady> {
    public getEventName(): Events.ClientReady {
        return Events.ClientReady;
    }

    public async execute(bot: Bot, client: Client): Promise<void> {
        bot.sysInfo = await getSysInfo(bot.logger.child('App'));

        const log = bot.logger.child('App');

        log.info('Versions', {
            bot: bot.sysInfo.bot_version,
            node: bot.sysInfo.node_version,
            discordjs: bot.sysInfo.dc_version,
            lavashark: bot.sysInfo.shark_version
        });

        await this.#registerSlashCommands(bot, client);
        await this.#initializeLavalink(bot, client);
        this.#setupBotPresence(bot, client);
        await this.#validateConfiguration(bot, client);

        log.info('Shard is ready', {
            user: client.user?.username,
            shard: `${(client.shard?.ids[0] ?? 0) + 1}/${client.shard?.count ?? 1}`
        });

        if (!client.shutdown?.isActive) {
            client.shardReporter?.start();
        }
    }

    /**
     * Register slash commands if enabled
     * @private
     */
    async #registerSlashCommands(bot: Bot, client: Client): Promise<void> {
        if (bot.config.bot.slashCommand) {
            bot.logger.child('App').info('Registering the slash commands');

            const commands = client.commands.getAll();
            const slashCommands = buildSlashCommandsWithLocalizations(commands, bot);

            await client.application?.commands.set(slashCommands);
        }
        else {
            bot.logger.child('App').info('Slash commands are disabled');
        }
    }

    /**
     * Initialize Lavalink connection and handle auto-join / queue restore
     * @private
     */
    async #initializeLavalink(bot: Bot, client: Client): Promise<void> {
        client.lavashark.once('nodeConnect', async () => {
            if (client.shutdown?.isActive) return;

            // No playback starts during maintenance, and the queues left by the last run are dropped
            if (bot.maintenanceManager?.isEnabled()) {
                bot.logger.child('App').info('Maintenance mode is on, queues are not restored and no channel is joined');
                await bot.maintenanceManager.apply(client);
                return;
            }

            // Every shard restores the queues of its own guilds.
            // Queue persistence restore takes priority over bare auto-join
            if (bot.config.queuePersistence.enabled && client.queuePersistence) {
                await this.#restorePersistedQueues(bot, client);
            }

            if (client.shutdown?.isActive) return;

            if ((client.shard?.ids[0] ?? 0) + 1 >= (client.shard?.count ?? 1)) {
                // Auto-join only if no persisted queue was restored for this channel
                if (bot.config.bot.startupAutoJoin) {
                    const qp = client.queuePersistence;
                    const channelId = bot.config.bot.specifyVoiceChannel;
                    const hasPersistedData = qp && channelId && qp.hasPersistedQueueForChannel(channelId);

                    if (!hasPersistedData) {
                        await this.#handleAutoJoin(bot, client);
                    } else {
                        bot.logger.child('App').info('Not joining the channel, its queue was restored');
                    }
                }
            }
        });

        client.lavashark.start(String(client.user?.id));
    }

    /**
     * Restore persisted queues from database on startup
     * @private
     */
    async #restorePersistedQueues(bot: Bot, client: Client): Promise<void> {
        try {
            const queuePersistence = client.queuePersistence;
            if (!queuePersistence) return;

            const queues = queuePersistence.loadQueues(client);

            for (const queueData of queues) {
                // The queues that are not restored yet stay persisted for the next start
                if (client.shutdown?.isActive) return;

                await queuePersistence.restoreQueue(client, queueData);
            }

            if (queues.length > 0) {
                bot.logger.child('App').info('Restored the saved queues', { count: queues.length });
            }
        } catch (error) {
            bot.logger.child('App').error('Failed to restore the saved queues', error);
        }
    }

    /**
     * Handle automatic voice channel join on startup
     * @private
     */
    async #handleAutoJoin(bot: Bot, client: Client): Promise<void> {
        const channel = await client.channels.fetch(bot.config.bot.specifyVoiceChannel ?? '0');

        if (!channel || channel.type !== ChannelType.GuildVoice) {
            bot.logger.child('App').warn('specifyVoiceChannel was not found, disabled', { channelId: bot.config.bot.specifyVoiceChannel });
            bot.logger.child('App').warn('specifyVoiceChannel is incorrect, startupAutoJoin disabled');

            bot.config.bot.specifyVoiceChannel = null;
            bot.config.bot.startupAutoJoin = false;

            return;
        }

        // Creates the audio player
        const player = client.lavashark.createPlayer({
            guildId: channel.guildId,
            voiceChannelId: channel.id,
            textChannelId: channel.id,
            selfDeaf: true
        });

        if (!player.setting) {
            player.setting = {
                queuePage: null,
                volume: null,
                fairQueueRotation: []
            };
        }

        try {
            // Connects to the voice channel
            await player.connect();
            bot.logger.child('App').info('Joining the voice channel', { channel: (channel as any).name, channelId: bot.config.bot.specifyVoiceChannel });

            // Set idle voice status after auto-join
            if (bot.config.bot.voiceStatusIdleText && bot.config.bot.voiceStatusEmojis.length > 0) {
                await setIdleVoiceStatus(bot, client, channel.id);
            }
        } catch (error) {
            bot.logger.child('App').error('Failed to join the voice channel at startup', error);
        }
    }

    /**
     * Setup bot presence (status and activity)
     * @private
     */
    #setupBotPresence(bot: Bot, client: Client): void {
        setBotPresence(bot, client);

        // Prevent the disappearance of the activity status
        setInterval(() => setBotPresence(bot, client), 10 * 60 * 1000); // 10 minutes
    }

    /**
     * Validate and log configuration settings
     * @private
     */
    async #validateConfiguration(bot: Bot, client: Client): Promise<void> {
        // Check specify message channel ID
        if (bot.config.bot.specifyMessageChannel) {
            const channel = await client.channels.fetch(bot.config.bot.specifyMessageChannel);

            if (!channel) {
                bot.logger.child('App').warn('specifyMessageChannel was not found, disabled', { channelId: bot.config.bot.specifyMessageChannel });
                bot.config.bot.specifyMessageChannel = null;
            }
            else {
                bot.logger.child('App').info('specifyMessageChannel is set', { channel: (channel as any).name, channelId: bot.config.bot.specifyMessageChannel });
            }
        }

        // Check specify voice channel ID
        if (bot.config.bot.specifyVoiceChannel) {
            const channel = await client.channels.fetch(bot.config.bot.specifyVoiceChannel);

            if (!channel) {
                bot.logger.child('App').warn('specifyVoiceChannel was not found, disabled', { channelId: bot.config.bot.specifyVoiceChannel });
                bot.logger.child('App').warn('specifyVoiceChannel is incorrect, startupAutoJoin disabled');

                bot.config.bot.specifyVoiceChannel = null;
                bot.config.bot.startupAutoJoin = false;
            }
            else {
                bot.logger.child('App').info('specifyVoiceChannel is set', { channel: (channel as any).name, channelId: bot.config.bot.specifyVoiceChannel });

                if (bot.config.bot.startupAutoJoin) {
                    bot.logger.child('App').info('startupAutoJoin is enabled');
                }
                else {
                    bot.logger.child('App').info('startupAutoJoin is disabled');
                }
            }
        }

        bot.logger.child('App').info('Admins', { users: bot.config.bot.admin.join(', ') });
    }
}
