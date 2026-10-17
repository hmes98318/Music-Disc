import { ChannelType, Events } from 'discord.js';

import { BaseDiscordEvent } from './base/BaseDiscordEvent.js';
import { getSysInfo } from '../../utils/functions/getSysInfo.js';
import { setBotPresence } from '../../utils/functions/setBotPresence.js';
import { setIdleVoiceStatus } from '../../utils/functions/setVoiceStatus.js';
import { cst } from '../../utils/constants.js';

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
        bot.sysInfo = await getSysInfo();

        const release = {
            bot: `${bot.config.bot.name}: ${cst.color.cyan}${bot.sysInfo.bot_version}${cst.color.white}`,
            nodejs: `Node.js:    ${cst.color.cyan}${bot.sysInfo.node_version}${cst.color.white}`,
            djs: `Discord.js: ${cst.color.cyan}${bot.sysInfo.dc_version}${cst.color.white}`,
            shark: `LavaShark:  ${cst.color.cyan}${bot.sysInfo.shark_version}${cst.color.white}`,
        };

        bot.logger.log( bot.shardId, `+-----------------------+`);
        bot.logger.log( bot.shardId, `| ${release.bot.padEnd(30, ' ')} |`);
        bot.logger.log( bot.shardId, `| ${release.nodejs.padEnd(30, ' ')} |`);
        bot.logger.log( bot.shardId, `| ${release.djs.padEnd(30, ' ')} |`);
        bot.logger.log( bot.shardId, `| ${release.shark.padEnd(30, ' ')} |`);
        bot.logger.log( bot.shardId, `+-----------------------+`);

        await this.#registerSlashCommands(bot, client);
        await this.#initializeLavalink(bot, client);
        this.#setupBotPresence(bot, client);
        await this.#validateConfiguration(bot, client);

        bot.logger.discord( bot.shardId, `>>> Logged in as ${client.user?.username}`);
        bot.logger.log( bot.shardId, `${cst.color.green}*** Launched shard ${bot.shardId + 1} / ${client.shard?.count} ***${cst.color.white}`);
    }

    /**
     * Register slash commands if enabled
     * @private
     */
    async #registerSlashCommands(bot: Bot, client: Client): Promise<void> {
        if (bot.config.bot.slashCommand) {
            bot.logger.log( bot.shardId, 'Enable slash command with i18n localizations.');

            const commands = client.commands.getAll();
            const slashCommands = buildSlashCommandsWithLocalizations(commands, bot);

            await client.application?.commands.set(slashCommands);
        }
        else {
            bot.logger.log( bot.shardId, 'Disable slash command.');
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
                bot.logger.log( bot.shardId, 'Maintenance mode is on: skipping queue restore and auto-join.');
                await bot.maintenanceManager.apply(client);
                return;
            }

            // Every shard restores the queues of its own guilds.
            // Queue persistence restore takes priority over bare auto-join
            if (bot.config.queuePersistence.enabled && client.queuePersistence) {
                await this.#restorePersistedQueues(bot, client);
            }

            if (client.shutdown?.isActive) return;

            if (bot.shardId + 1 >= (client.shard?.count ?? 1)) {
                // Auto-join only if no persisted queue was restored for this channel
                if (bot.config.bot.startupAutoJoin) {
                    const qp = client.queuePersistence;
                    const channelId = bot.config.bot.specifyVoiceChannel;
                    const hasPersistedData = qp && channelId && qp.hasPersistedQueueForChannel(channelId);

                    if (!hasPersistedData) {
                        await this.#handleAutoJoin(bot, client);
                    } else {
                        bot.logger.log( bot.shardId, 'Skipping auto-join: queue persistence restored for this channel.');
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

            // Set idle voice status before restore attempts as a safety net
            for (const queueData of queues) {
                await setIdleVoiceStatus(bot, client, queueData.voiceChannelId);
            }

            for (const queueData of queues) {
                // The queues that are not restored yet stay persisted for the next start
                if (client.shutdown?.isActive) return;

                await queuePersistence.restoreQueue(client, queueData);
            }

            if (queues.length > 0) {
                bot.logger.log( bot.shardId, `Restored ${queues.length} persisted queue(s) on startup.`);
            }
        } catch (error) {
            bot.logger.error( bot.shardId, `Failed to restore persisted queues: ${error}`);
        }
    }

    /**
     * Handle automatic voice channel join on startup
     * @private
     */
    async #handleAutoJoin(bot: Bot, client: Client): Promise<void> {
        const channel = await client.channels.fetch(bot.config.bot.specifyVoiceChannel ?? '0');

        if (!channel || channel.type !== ChannelType.GuildVoice) {
            bot.logger.log( bot.shardId, `The specified voice channel not found, set to disabled. (${bot.config.bot.specifyVoiceChannel})`);
            bot.logger.log( bot.shardId, `The specifyVoiceChannel value is incorrect, set startupAutoJoin to disabled.`);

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
            bot.logger.log( bot.shardId, `Auto join voice channel : ${(channel as any).name || 'Unknown channel'} (${bot.config.bot.specifyVoiceChannel})`);

            // Set idle voice status after auto-join
            if (bot.config.bot.voiceStatusIdleText && bot.config.bot.voiceStatusEmojis.length > 0) {
                await setIdleVoiceStatus(bot, client, channel.id);
            }
        } catch (error) {
            bot.logger.error( bot.shardId, 'Error startup auto joining channel: ' + error);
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
                bot.logger.log( bot.shardId, `The specified message channel not found, set to disabled. (${bot.config.bot.specifyMessageChannel})`);
                bot.config.bot.specifyMessageChannel = null;
            }
            else {
                bot.logger.log( bot.shardId, `Set specify message channel : ${(channel as any).name || 'Unknown channel'} (${bot.config.bot.specifyMessageChannel})`);
            }
        }

        // Check specify voice channel ID
        if (bot.config.bot.specifyVoiceChannel) {
            const channel = await client.channels.fetch(bot.config.bot.specifyVoiceChannel);

            if (!channel) {
                bot.logger.log( bot.shardId, `The specified voice channel not found, set to disabled. (${bot.config.bot.specifyVoiceChannel})`);
                bot.logger.log( bot.shardId, `The specifyVoiceChannel value is incorrect, set startupAutoJoin to disabled.`);

                bot.config.bot.specifyVoiceChannel = null;
                bot.config.bot.startupAutoJoin = false;
            }
            else {
                bot.logger.log( bot.shardId, `Set specify voice channel : ${(channel as any).name || 'Unknown channel'} (${bot.config.bot.specifyVoiceChannel})`);

                if (bot.config.bot.startupAutoJoin) {
                    bot.logger.log( bot.shardId, `Set startupAutoJoin Enabled.`);
                }
                else {
                    bot.logger.log( bot.shardId, `Set startupAutoJoin to disabled.`);
                }
            }
        }

        bot.logger.log( bot.shardId, `Set admin as user ID : ${JSON.stringify(bot.config.bot.admin)}`);
    }
}
