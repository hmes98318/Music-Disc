import { Client, GatewayIntentBits } from 'discord.js';
import { LavaShark } from 'lavashark';

import {
    checkNodesStats,
    loadCommands,
    loadDiscordEvents,
    loadDatabase,
    loadI18Next,
    loadLavaSharkEvents,
    setEnvironment
} from './loader/index.js';
import { Logger } from './lib/Logger.js';
import { BlacklistManager } from './lib/BlacklistManager.js';
import { GuildLanguageManager } from './lib/GuildLanguageManager.js';
import { GuildVolumeManager } from './lib/GuildVolumeManager.js';
import { MaintenanceManager } from './lib/MaintenanceManager.js';
import { DashboardManager } from './lib/DashboardManager.js';
import { QueuePersistence } from './lib/QueuePersistence.js';
import { PlaylistManager } from './lib/PlaylistManager.js';
import { RadioStationManager } from './lib/RadioStationManager.js';
import { ShardReporter } from './lib/shard/ShardReporter.js';
import { ShardShutdown } from './lib/shutdown/ShardShutdown.js';
import { cst } from './utils/constants.js';

import type { OutgoingDiscordPayload } from 'lavashark/typings/src/@types/LavaShark.types.js';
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
            sysInfo: {} as SystemInfo
        } as any;

        this.#client.shutdown = new ShardShutdown(this.bot, this.#client);
        this.#client.shutdown.listen();

        this.#client.shardReporter = new ShardReporter(this.#client);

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
                sendWS: (guildId, payload) => this.#sendVoicePayload(guildId, payload),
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
                sendWS: (guildId, payload) => this.#sendVoicePayload(guildId, payload)
            });

            this.bot.logger.log( this.bot.shardId, 'Spotify credentials not configured.');
        }

        // Initialize dashboard manager
        this.#client.dashboard = new DashboardManager(this.bot, this.#client);
        this.bot.logger.log( this.bot.shardId, 'Dashboard manager initialized.');

        // Initialize last played tracks map
        this.#client.lastPlayedTracks = new Map();

        // Initialize dynamic blacklist manager
        this.bot.blacklistManager = new BlacklistManager(this.bot);

        // Maintenance mode, switched from the web dashboard
        this.bot.maintenanceManager = new MaintenanceManager(this.bot);
        this.#client.maintenanceManager = this.bot.maintenanceManager;

        // Initialize queue persistence
        if (this.bot.config.queuePersistence.enabled) {
            this.#client.queuePersistence = new QueuePersistence(this.bot);
        }

        // Initialize guild language manager
        this.bot.guildLanguageManager = new GuildLanguageManager(this.bot);

        // Initialize guild volume manager
        this.bot.guildVolumeManager = new GuildVolumeManager(this.bot);

        // Initialize playlist manager
        this.bot.playlistManager = new PlaylistManager(this.bot);

        // Initialize radio station manager
        this.bot.radioStationManager = new RadioStationManager(this.bot);
    }


    public async init() {
        return Promise.resolve()
            .then(() => loadDatabase(this.bot))
            .then(() => {
                // The managers that read the database when they start
                this.#client.queuePersistence?.initialize();
                this.bot.guildLanguageManager!.initialize();
                this.bot.guildVolumeManager!.initialize();
            })
            .then(() => loadI18Next(this.bot, this.#client))
            .then(() => loadDiscordEvents(this.bot, this.#client))
            .then(() => loadLavaSharkEvents(this.bot, this.#client))
            .then(() => loadCommands(this.bot, this.#client))
            .then(() => checkNodesStats(this.bot, this.#client.lavashark))
            .then(async () => {
                if (this.#client.shutdown?.isActive) return;

                this.bot.logger.log( this.bot.shardId, cst.color.green + '*** All loaded successfully ***' + cst.color.white);
                await this.#client.login(process.env.BOT_TOKEN);

                this.bot.logger.log( this.bot.shardId, 'pid: ' + process.pid);
            });
    }

    /**
     * Send a voice state payload of LavaShark to the gateway.
     * Once the shard is shutting down only leaving is sent, nothing joins a channel anymore.
     * @private
     */
    #sendVoicePayload(guildId: string, payload: OutgoingDiscordPayload): void {
        if (this.#client.shutdown?.isActive && payload.d.channel_id !== null) return;

        this.#client.guilds.cache.get(guildId)?.shard.send(payload);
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
