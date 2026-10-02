import { Client, GatewayIntentBits } from 'discord.js';
import { LavaShark } from 'lavashark';

import {
    checkNodesStats,
    loadCommands,
    loadDiscordEvents,
    loadI18Next,
    loadLavaSharkEvents,
    setEnvironment
} from './loader/index.js';
import { Logger } from './lib/Logger.js';
import { BlacklistManager } from './lib/BlacklistManager.js';
import { GuildLanguageManager } from './lib/GuildLanguageManager.js';
import { GuildVolumeManager } from './lib/GuildVolumeManager.js';
import { MaintenanceManager } from './lib/MaintenanceManager.js';
import { PlayerSession } from './lib/PlayerSession.js';
import { DashboardManager } from './lib/DashboardManager.js';
import { DatabaseManager } from './lib/DatabaseManager.js';
import { QueuePersistence } from './lib/QueuePersistence.js';
import { PlaylistManager } from './lib/PlaylistManager.js';
import { RadioStationManager } from './lib/RadioStationManager.js';
import { cst } from './utils/constants.js';

import type { Bot, SystemInfo } from './@types/index.js';


class App {
    public bot: Bot;
    #client: Client;

    constructor() {
        this.#client = new Client({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.GuildVoiceStates,
                GatewayIntentBits.MessageContent
            ]
        });

        this.bot = {
            shardId: this.#client.shard?.ids[0] ?? -1,
            blacklist: cst.config.blacklist,
            config: cst.config,
            logger: new Logger(cst.logger.format, cst.logger.logDir),
            sysInfo: {} as SystemInfo,
            stats: {
                guildsCount: [-1],
                lastRefresh: null,
            }
        } as any;

        setEnvironment(this.bot.config);
        this.bot.logger.log( this.bot.shardId, 'Set environment variables.');

        if (this.bot.config.blacklist.length > 0) {
            this.bot.logger.log( this.bot.shardId, 'Blacklist loaded: ' + this.bot.config.blacklist.length + ' users');
        }
        else {
            this.bot.logger.log( this.bot.shardId, 'No blacklist entries found.');
        }

        if (this.bot.config.spotify.clientId && this.bot.config.spotify.clientSecret) {
            this.#client.lavashark = new LavaShark({
                nodes: this.bot.config.nodeList,
                sendWS: (guildId, payload) => { this.#client.guilds.cache.get(guildId)?.shard.send(payload); },
                spotify: {
                    clientId: this.bot.config.spotify.clientId,
                    clientSecret: this.bot.config.spotify.clientSecret
                }
            });

            this.bot.logger.log( this.bot.shardId, 'Spotify credentials configured.');
        }
        else {
            this.#client.lavashark = new LavaShark({
                nodes: this.bot.config.nodeList,
                sendWS: (guildId, payload) => { this.#client.guilds.cache.get(guildId)?.shard.send(payload); }
            });

            this.bot.logger.log( this.bot.shardId, 'Spotify credentials not configured.');
        }

        // Initialize dashboard manager
        this.#client.dashboard = new DashboardManager(this.bot, this.#client);
        this.bot.logger.log( this.bot.shardId, 'Dashboard manager initialized.');

        // Initialize last played tracks map
        this.#client.lastPlayedTracks = new Map();

        // Initialize shared SQLite database
        this.bot.databaseManager = new DatabaseManager(this.bot);
        this.bot.databaseManager.initialize();

        // Initialize dynamic blacklist manager
        this.bot.blacklistManager = new BlacklistManager(this.bot);

        // Maintenance mode, switched from the web dashboard
        this.bot.maintenanceManager = new MaintenanceManager(this.bot);
        this.#client.maintenanceManager = this.bot.maintenanceManager;

        // Initialize queue persistence
        if (this.bot.config.queuePersistence.enabled) {
            this.#client.queuePersistence = new QueuePersistence(this.bot);
            this.#client.queuePersistence.initialize();
        }

        // Initialize guild language manager
        this.bot.guildLanguageManager = new GuildLanguageManager(this.bot);
        this.bot.guildLanguageManager.initialize();

        // Initialize guild volume manager
        this.bot.guildVolumeManager = new GuildVolumeManager(this.bot);
        this.bot.guildVolumeManager.initialize();

        // Initialize playlist manager
        this.bot.playlistManager = new PlaylistManager(this.bot);

        // Initialize radio station manager
        this.bot.radioStationManager = new RadioStationManager(this.bot);
    }


    public async init() {
        return Promise.resolve()
            .then(() => loadI18Next(this.bot, this.#client))
            .then(() => loadDiscordEvents(this.bot, this.#client))
            .then(() => loadLavaSharkEvents(this.bot, this.#client))
            .then(() => loadCommands(this.bot, this.#client))
            .then(() => checkNodesStats(this.bot, this.#client.lavashark))
            .then(async () => {
                this.bot.logger.log( this.bot.shardId, cst.color.green + '*** All loaded successfully ***' + cst.color.white);
                await this.#client.login(process.env.BOT_TOKEN);

                this.#setShutdownSignalHandlers();
                this.bot.logger.log( this.bot.shardId, 'pid: ' + process.pid);
            });
    }

    /**
     * Set shutdown signal handlers for SIGINT and SIGTERM
     * @private
     */
    #setShutdownSignalHandlers(): void {
        let isShuttingDown = false;

        const shutdown = async (signal: string) => {
            if (isShuttingDown) return;
            isShuttingDown = true;

            this.bot.logger.log( this.bot.shardId, `Received ${signal}. Closing server gracefully...`);

            const timeout = setTimeout(() => {
                this.bot.logger.log( this.bot.shardId, `Force shutting down due to timeout...`);
                process.exit(1);
            }, 30 * 1000);

            try {
                // Stop periodic saves and save all active queues in parallel before shutdown
                if (this.bot.config.queuePersistence.enabled && this.#client.queuePersistence) {
                    this.bot.logger.log( this.bot.shardId, 'Saving active queues before shutdown...');
                    this.#client.queuePersistence.stopAllPeriodicSaves();
                    const players = Array.from(this.#client.lavashark?.players?.values() ?? []);
                    await Promise.allSettled(
                        players.map(player => this.#client.queuePersistence!.saveQueue(player))
                    );
                }

                // Close the lavashark players connections
                this.bot.logger.log( this.bot.shardId, 'Closing voice channel connection...');
                const activePlayers = Array.from(this.#client.lavashark?.players?.values() ?? []);
                await Promise.allSettled(
                    activePlayers.map(player => PlayerSession.destroy(this.bot, this.#client, player))
                );
                this.bot.logger.log( this.bot.shardId, 'Voice channel connection closed.');

                // Close the lavashark nodes connections
                this.bot.logger.log( this.bot.shardId, 'Closing lavashark nodes...');
                if (this.#client.lavashark?.nodes) {
                    for (const node of this.#client.lavashark.nodes) {
                        try {
                            node.disconnect();
                        } catch (_) {}
                    }
                }
                this.bot.logger.log( this.bot.shardId, 'Lavashark nodes closed.');

                // Close discord.js connection
                this.bot.logger.log( this.bot.shardId, 'Closing discord.js connection...');
                await this.#client.destroy();
                this.bot.logger.log( this.bot.shardId, 'Discord.js connection closed.');

                // Stop queue persistence timers
                if (this.bot.config.queuePersistence.enabled && this.#client.queuePersistence) {
                    this.bot.logger.log( this.bot.shardId, 'Stopping queue persistence timers...');
                    this.#client.queuePersistence.close();
                }

                // Clear guild language manager cache
                if (this.bot.guildLanguageManager) {
                    this.bot.logger.log( this.bot.shardId, 'Clearing guild language manager...');
                    this.bot.guildLanguageManager.close();
                }

                // Clear guild volume manager cache
                if (this.bot.guildVolumeManager) {
                    this.bot.logger.log( this.bot.shardId, 'Clearing guild volume manager...');
                    this.bot.guildVolumeManager.close();
                }

                if (this.bot.databaseManager) {
                    this.bot.logger.log( this.bot.shardId, 'Closing shared database...');
                    this.bot.databaseManager.close();
                }

                clearTimeout(timeout);
                this.bot.logger.log( this.bot.shardId, 'Server closed gracefully.');

                process.exit(0);
            } catch (error) {
                this.bot.logger.error( this.bot.shardId, `Error during shutdown: ${error}`);
                clearTimeout(timeout);
                process.exit(1);
            }
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
    }
}


const main = async () => {
    const app = new App();
    await app.init();
};

main();


process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Promise Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception thrown:', error);
});
