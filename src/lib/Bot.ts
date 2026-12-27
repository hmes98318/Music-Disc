import { BaseBot } from './BaseBot.js';
import { BlacklistManager } from './BlacklistManager.js';
import { GuildLanguageManager } from './GuildLanguageManager.js';
import { GuildVolumeManager } from './GuildVolumeManager.js';
import { PlaylistManager } from './PlaylistManager.js';
import { RadioStationManager } from './RadioStationManager.js';

import type { Config } from '../@types/index.js';
import type { Logger } from './logger/Logger.js';


/**
 * The bot of a shard: everything that serves the guilds
 */
export class Bot extends BaseBot {
    public readonly blacklistManager: BlacklistManager;
    public readonly guildLanguageManager: GuildLanguageManager;
    public readonly guildVolumeManager: GuildVolumeManager;
    public readonly playlistManager: PlaylistManager;
    public readonly radioStationManager: RadioStationManager;

    constructor(config: Config, logger: Logger) {
        super(config, logger);
        this.blacklistManager = new BlacklistManager(this);
        this.guildLanguageManager = new GuildLanguageManager(this);
        this.guildVolumeManager = new GuildVolumeManager(this);
        this.playlistManager = new PlaylistManager(this);
        this.radioStationManager = new RadioStationManager(this);
    }
}
