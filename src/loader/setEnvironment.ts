import { ActivityType } from 'discord.js';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

import { DJModeEnum } from './../@types/index.js';
import { describeConfigGap, fillMissingConfig } from '../utils/functions/fillMissingConfig.js';
import { LOG_LEVELS } from '../lib/logger/Logger.js';
import { isRecord } from '../utils/functions/isRecord.js';

import type { Config } from './../@types/index.js';
import type { Logger } from '../lib/logger/Logger.js';


const configModuleUrl = pathToFileURL(path.resolve('config.js')).href;

/**
 * Read the `config` that `config.js` exports
 */
const loadConfig = async (): Promise<Config> => {
    const module: unknown = await import(configModuleUrl);
    if (!isRecord(module) || !isRecord(module.config)) {
        throw new TypeError('config.js must export an object named "config"');
    }

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- fillMissingConfig checks each setting against the type of its default before it is read
    return module.config as Config;
};

const config = await loadConfig();


/**
 * Build the running configuration from `config.js`, falling back to the defaults for anything it lacks.
 *
 * @param defaultConfig - The default configuration; replaced in place with the result
 * @param logger - When given, every setting `config.js` lacks is logged as a warning.
 *                 Only the controller passes it, so shards do not repeat the warnings.
 */
const setEnvironment = (defaultConfig: Config, logger?: Logger) => {
    for (const gap of fillMissingConfig(config, defaultConfig)) {
        logger?.child('Config').warn(describeConfigGap(gap));
    }

    defaultConfig.bot = {
        textCommand: config.bot.textCommand ?? defaultConfig.bot.textCommand,
        slashCommand: config.bot.slashCommand ?? defaultConfig.bot.slashCommand,

        // Admin of the bot (user_id[])
        admin: (Array.isArray(config.bot.admin) && config.bot.admin.length > 0)
            ? config.bot.admin
            : defaultConfig.bot.admin,

        // DJ of the bot (user_id[])
        dj: (Array.isArray(config.bot.dj) && config.bot.dj.length > 0)
            ? config.bot.dj
            : defaultConfig.bot.dj,
        djRoleId: (/^\d+$/).test(String(config.bot.djRoleId))
            ? String(config.bot.djRoleId)
            : defaultConfig.bot.djRoleId,
        djMode: Object.values(DJModeEnum).some((mode) => mode === config.bot.djMode)
            ? config.bot.djMode
            : defaultConfig.bot.djMode,
        djLeave: {
            mode: (config.bot.djLeave?.mode === 'PLAY' || config.bot.djLeave?.mode === 'COOLDOWN')
                ? config.bot.djLeave.mode
                : defaultConfig.bot.djLeave.mode,
            cooldown: isNumber(config.bot.djLeave?.cooldown)
                ? config.bot.djLeave.cooldown
                : defaultConfig.bot.djLeave.cooldown,
        },

        clientSecret: config.bot.clientSecret || defaultConfig.bot.clientSecret,

        // Bot settings
        name: config.bot.name || defaultConfig.bot.name,
        prefix: config.bot.prefix || defaultConfig.bot.prefix,
        status: {
            online: STATUSES.includes(config.bot.status.online)
                ? config.bot.status.online
                : defaultConfig.bot.status.online,
            maintenance: STATUSES.includes(config.bot.status.maintenance)
                ? config.bot.status.maintenance
                : defaultConfig.bot.status.maintenance,
        },
        activity: {
            name: config.bot.activity.name || defaultConfig.bot.activity.name,
            type: Object.values(ActivityType).includes(config.bot.activity.type)
                ? config.bot.activity.type
                : defaultConfig.bot.activity.type,
            state: config.bot.activity.state || defaultConfig.bot.activity.state,
            url: config.bot.activity.url || defaultConfig.bot.activity.url,
        },
        embedsColors: {
            message: config.bot.embedsColors.message || defaultConfig.bot.embedsColors.message,
            success: config.bot.embedsColors.success || defaultConfig.bot.embedsColors.success,
            error: config.bot.embedsColors.error || defaultConfig.bot.embedsColors.error,
            warning: config.bot.embedsColors.warning || defaultConfig.bot.embedsColors.warning
        },

        // Volume settings
        volume: {
            default: isNumber(config.bot.volume.default)
                ? config.bot.volume.default
                : defaultConfig.bot.volume.default,
            max: isNumber(config.bot.volume.max)
                ? config.bot.volume.max
                : defaultConfig.bot.volume.max
        },

        // Auto leave channel settings
        autoLeave: {
            enabled: config.bot.autoLeave.enabled ?? defaultConfig.bot.autoLeave.enabled,
            cooldown: isNumber(config.bot.autoLeave.cooldown)
                ? config.bot.autoLeave.cooldown
                : defaultConfig.bot.autoLeave.cooldown
        },

        // Show voice channel updates
        displayVoiceState: config.bot.displayVoiceState ?? defaultConfig.bot.displayVoiceState,

        specifyMessageChannel: (/^\d+$/).test(String(config.bot.specifyMessageChannel))
            ? String(config.bot.specifyMessageChannel)
            : defaultConfig.bot.specifyMessageChannel,

        specifyVoiceChannel: (/^\d+$/).test(String(config.bot.specifyVoiceChannel))
            ? String(config.bot.specifyVoiceChannel)
            : defaultConfig.bot.specifyVoiceChannel,

        startupAutoJoin: ((/^\d+$/).test(String(config.bot.specifyVoiceChannel)) && config.bot.startupAutoJoin),

        i18n: {
            localePath: config.bot.i18n.localePath || defaultConfig.bot.i18n.localePath,
            defaultLocale: config.bot.i18n.defaultLocale || defaultConfig.bot.i18n.defaultLocale
        },

        maxQueuedSongs: {
            enabled: config.bot.maxQueuedSongs?.enabled ?? defaultConfig.bot.maxQueuedSongs.enabled,
            global: isNumber(config.bot.maxQueuedSongs?.global)
                ? config.bot.maxQueuedSongs.global
                : defaultConfig.bot.maxQueuedSongs.global,
            default: isNumber(config.bot.maxQueuedSongs?.default)
                ? config.bot.maxQueuedSongs.default
                : defaultConfig.bot.maxQueuedSongs.default,
            djs: isNumber(config.bot.maxQueuedSongs?.djs)
                ? config.bot.maxQueuedSongs.djs
                : defaultConfig.bot.maxQueuedSongs.djs,
            roles: (config.bot.maxQueuedSongs?.roles && typeof config.bot.maxQueuedSongs.roles === 'object')
                ? config.bot.maxQueuedSongs.roles
                : defaultConfig.bot.maxQueuedSongs.roles
        },

        fairQueue: config.bot.fairQueue ?? defaultConfig.bot.fairQueue,

        voiceStatusEmojis: Array.isArray(config.bot.voiceStatusEmojis)
            ? config.bot.voiceStatusEmojis
            : defaultConfig.bot.voiceStatusEmojis,

        voiceStatusIdleText: (typeof config.bot.voiceStatusIdleText === 'string')
            ? config.bot.voiceStatusIdleText
            : defaultConfig.bot.voiceStatusIdleText
    };

    // Lavalink node list
    defaultConfig.nodeList = (Array.isArray(config.nodeList) && config.nodeList.length > 0)
        ? config.nodeList
        : defaultConfig.nodeList;

    // Spotify credentials
    defaultConfig.spotify = {
        clientId: config.spotify.clientId || defaultConfig.spotify.clientId,
        clientSecret: config.spotify.clientSecret || defaultConfig.spotify.clientSecret
    };

    defaultConfig.blacklist = (Array.isArray(config.blacklist) && config.blacklist.length > 0)
        ? config.blacklist
        : defaultConfig.blacklist;

    // Web dashboard settings
    defaultConfig.webDashboard = {
        enabled: config.webDashboard.enabled ?? defaultConfig.webDashboard.enabled,
        port: isNumber(config.webDashboard.port)
            ? config.webDashboard.port
            : defaultConfig.webDashboard.port,
        loginType: ['USER', 'OAUTH2'].includes(config.webDashboard.loginType)
            ? config.webDashboard.loginType
            : defaultConfig.webDashboard.loginType,

        user: {
            username: config.webDashboard.user.username || defaultConfig.webDashboard.user.username,
            password: config.webDashboard.user.password || defaultConfig.webDashboard.user.password
        },
        oauth2: {
            link: config.webDashboard.oauth2.link || defaultConfig.webDashboard.oauth2.link,
            redirectUri: config.webDashboard.oauth2.redirectUri || defaultConfig.webDashboard.oauth2.redirectUri
        },

        sessionManager: {
            validTime: config.webDashboard.sessionManager.validTime ?? defaultConfig.webDashboard.sessionManager.validTime,
            cleanupInterval: config.webDashboard.sessionManager.cleanupInterval ?? defaultConfig.webDashboard.sessionManager.cleanupInterval,
        },
        ipBlocker: {
            retryLimit: config.webDashboard.ipBlocker.retryLimit ?? defaultConfig.webDashboard.ipBlocker.retryLimit,
            unlockTimeoutDuration: config.webDashboard.ipBlocker.unlockTimeoutDuration ?? defaultConfig.webDashboard.ipBlocker.unlockTimeoutDuration,
            cleanupInterval: config.webDashboard.ipBlocker.cleanupInterval ?? defaultConfig.webDashboard.ipBlocker.cleanupInterval,
        }
    };

    // Local Lavalink node
    defaultConfig.localNode = {
        enabled: config.localNode.enabled ?? defaultConfig.localNode.enabled,
        autoRestart: config.localNode.autoRestart ?? defaultConfig.localNode.autoRestart,
        downloadLink: config.localNode.downloadLink || defaultConfig.localNode.downloadLink
    };

    defaultConfig.command = {
        disableCommand: Array.isArray(config.command.disableCommand)
            ? config.command.disableCommand
            : defaultConfig.command.disableCommand,
        botAdminCommand: Array.isArray(config.command.botAdminCommand)
            ? config.command.botAdminCommand
            : defaultConfig.command.botAdminCommand,
        guildAdminCommand: Array.isArray(config.command.guildAdminCommand)
            ? config.command.guildAdminCommand
            : defaultConfig.command.guildAdminCommand,
        djCommand: Array.isArray(config.command.djCommand)
            ? config.command.djCommand
            : defaultConfig.command.djCommand,
        requesterOnly: Array.isArray(config.command.requesterOnly)
            ? config.command.requesterOnly
            : defaultConfig.command.requesterOnly,
        requesterDjBypass: Array.isArray(config.command.requesterDjBypass)
            ? config.command.requesterDjBypass
            : defaultConfig.command.requesterDjBypass,
    };

    defaultConfig.database = {
        path: config.database?.path || defaultConfig.database.path
    };

    defaultConfig.queuePersistence = {
        enabled: config.queuePersistence?.enabled ?? defaultConfig.queuePersistence.enabled
    };

    defaultConfig.playlist = {
        enabled: config.playlist?.enabled ?? defaultConfig.playlist.enabled
    };

    defaultConfig.radio = {
        enabled: config.radio?.enabled ?? defaultConfig.radio.enabled
    };

    defaultConfig.logger = {
        level: LOG_LEVELS.includes(config.logger.level)
            ? config.logger.level
            : defaultConfig.logger.level,
        retentionDays: isNumber(config.logger.retentionDays) && config.logger.retentionDays >= 1
            ? config.logger.retentionDays
            : defaultConfig.logger.retentionDays
    };

};

export { setEnvironment };


const STATUSES = ['online', 'idle', 'dnd'];

const isNumber = (value: unknown): value is number => {
    return (typeof (value) === 'number' && !isNaN(value));
};
