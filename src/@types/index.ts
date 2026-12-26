import type {
    ActivityType,
    ChatInputCommandInteraction,
    ClientPresenceStatus,
    Message
} from 'discord.js';
import type { i18n } from 'i18next';
import type { LavaShark, Track } from 'lavashark';
import type { NodeOptions } from 'lavashark/typings/src/@types/index.js';

import type { Language } from '../lib/i18n/Language.js';
import type { Logger } from '../lib/logger/Logger.js';
import type { BlacklistManager } from '../lib/BlacklistManager.js';
import type { GuildLanguageManager } from '../lib/GuildLanguageManager.js';
import type { GuildVolumeManager } from '../lib/GuildVolumeManager.js';
import type { MaintenanceManager } from '../lib/MaintenanceManager.js';
import type { DashboardManager } from '../lib/DashboardManager.js';
import type { DatabaseManager } from '../lib/DatabaseManager.js';
import type { QueuePersistence } from '../lib/QueuePersistence.js';
import type { CommandRegistry } from '../commands/base/CommandRegistry.js';
import type { IPBlockerConfig, SessionManagerConfig } from './SessionManager.types.js';
import type { PlaylistManager } from '../lib/PlaylistManager.js';
import type { RadioStationManager } from '../lib/RadioStationManager.js';
import type { LogLevel } from './Logger.types.js';
import type { ShardReporter } from '../lib/shard/ShardReporter.js';
import type { ShardShutdown } from '../lib/shutdown/ShardShutdown.js';
import type { TrackFailureState } from './TrackFailure.types.js';

export * from './ButtonIds.types.js';
export * from './BaseCommand.types.js';
export * from './Database.types.js';
export * from './Logger.types.js';
export * from './Shard.types.js';
export * from './Shutdown.types.js';
export * from './TrackFailure.types.js';


declare module 'discord.js' {
    export interface Client {
        commands: CommandRegistry,
        lavashark: LavaShark,
        i18n: i18n;
        dashboard: DashboardManager;
        lastPlayedTracks: Map<string, Track>;
        queuePersistence?: QueuePersistence;
        maintenanceManager?: MaintenanceManager;
        shutdown?: ShardShutdown;
        shardReporter?: ShardReporter;
    }
}

declare module 'lavashark' {
    export interface Player {
        dashboardMsg: Message<boolean> | null;      // Dashboard message for this player
        metadata: Message<boolean> | ChatInputCommandInteraction | null;
        setting: PlayerSetting;
        djUsers?: Set<string>;              // Dynamic DJ users for this guild
        leaveTimeout?: NodeJS.Timeout;      // Timeout for DJ leave channel
        autoLeaveTimeout?: NodeJS.Timeout;  // Timeout for auto leave channel
        playlistLoad?: AbortController;     // Running background load of a stored playlist; owned by PlaylistSession
        trackFailures?: TrackFailureState;  // Owned by TrackFailureGuard
    }

    export interface Track {
        isRadio?: boolean;                  // Radio station request; set and read only by RadioSession
    }
}

export enum DJModeEnum {
    STATIC = 'STATIC',
    DYNAMIC = 'DYNAMIC',
}

export type DJMode = keyof typeof DJModeEnum;

export enum AdminModeEnum {
    STATIC = 'STATIC',
    DYNAMIC = 'DYNAMIC',
}

export type AdminMode = keyof typeof AdminModeEnum;

export type DJLeaveMode = 'PLAY' | 'COOLDOWN';

/**
 * Presence status of the bot in each mode
 */
export interface BotStatusConfig {
    online: ClientPresenceStatus;
    maintenance: ClientPresenceStatus;
}

export interface DJLeaveConfig {
    mode: DJLeaveMode;
    cooldown: number;
}

export interface PlayerSetting {
    queuePage: QueuePage | null;
    volume: number | null;
    fairQueueRotation?: string[];
}

export interface QueuePage {
    maxPage: number;
    curPage: number;
    msg: Message<boolean> | null;
}


export enum LoginTypeEnum {
    USER = 'USER',
    OAUTH2 = 'OAUTH2',
}

export type LoginType = keyof typeof LoginTypeEnum;


export type Bot = {
    config: Config;
    logger: Logger;
    sysInfo: SystemInfo;
    i18n: i18n;
    lang: Language;
    databaseManager?: DatabaseManager;
    blacklistManager?: BlacklistManager;
    maintenanceManager?: MaintenanceManager;
    guildLanguageManager?: GuildLanguageManager;
    guildVolumeManager?: GuildVolumeManager;
    playlistManager?: PlaylistManager;
    radioStationManager?: RadioStationManager;
}

/**
 * Constants variables
 */
export type Config = {
    bot: BotConfig;
    nodeList: NodeOptions[];
    spotify: SpotifyConfig;
    blacklist: string[];
    webDashboard: WebDashboardConfig;
    localNode: LocalNodeConfig;
    command: CommandConfig;
    database: DatabaseConfig;
    queuePersistence: QueuePersistenceConfig;
    playlist: PlaylistConfig;
    radio: RadioConfig;
    logger: LoggerConfig;
};

export type LoggerConfig = {
    /** The least severe level that is logged */
    level: LogLevel;
    /** Log files older than this are deleted */
    retentionDays: number;
};

export type PlaylistConfig = {
    enabled: boolean;
};

export type RadioConfig = {
    enabled: boolean;
};

export type BotConfig = {
    textCommand: boolean;
    slashCommand: boolean;
    adminMode: AdminMode;
    admin: string[];
    djMode: DJMode;
    dj: string[];
    djRoleId: string | null;
    djLeave: DJLeaveConfig;
    clientSecret: string;

    name: string;
    prefix: string;
    status: BotStatusConfig;
    activity: {
        type: ActivityType;
        name: string;
        state?: string;
        url?: string;
    }
    embedsColors: {
        message: string;
        success: string;
        error: string;
        warning: string;
    };
    volume: {
        default: number;
        max: number;
    };
    autoLeave: {
        enabled: boolean;
        cooldown: number;
    };
    displayVoiceState: boolean;
    specifyMessageChannel: string | null;
    specifyVoiceChannel: string | null;
    startupAutoJoin: boolean;
    i18n: {
        localePath: string;
        defaultLocale: string;
    };
    maxQueuedSongs: MaxQueuedSongsConfig;
    fairQueue: boolean;
    voiceStatusEmojis: string[];
    voiceStatusIdleText: string;
};

export type SpotifyConfig = {
    clientId: string | null;
    clientSecret: string | null;
}

export type WebDashboardConfig = {
    enabled: boolean;
    port: number;
    loginType: LoginType;
    user: {
        username: string;
        password: string;
    };
    oauth2: {
        link: string;
        redirectUri: string;
    };
    sessionManager: SessionManagerConfig;
    ipBlocker: IPBlockerConfig;
};

export type LocalNodeConfig = {
    enabled: boolean;
    autoRestart: boolean;
    downloadLink?: string;
};

export type CommandConfig = {
    disableCommand: string[];
    adminCommand: string[];
    djCommand: string[];
    requesterOnly: string[];
    requesterDjBypass: string[];
};

export type DatabaseConfig = {
    path: string;
};

export type MaxQueuedSongsConfig = {
    enabled: boolean;
    global: number;
    default: number;
    djs: number;
    roles: Record<string, number>;
};

export type QueuePersistenceConfig = {
    enabled: boolean;
};


export type SystemInfo = {
    startupTime: Date;
    os_version: string;
    bot_version: string;
    node_version: string;
    dc_version: string;
    shark_version: string;
    cpu: string;
}

export type SystemStatus = {
    load: {
        /** 0–100 */
        percent: number;
        detail: string;
    };
    memory: {
        /** 0–100 */
        percent: number;
        detail: string;
    };
    heap: {
        /** 0–100 */
        percent: number;
        detail: string;
    };
    uptime: string;
    ping: {
        bot: string;
        api: number;
    };
    serverCount: number;
    playing: number;
}


export enum LoadType {
    TRACK = 'track',
    PLAYLIST = 'playlist',
    SEARCH = 'search',
    EMPTY = 'empty',
    ERROR = 'error'
}
