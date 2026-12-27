/**
 * @type {import('./src/@types/index.js').Config} - Bot config
 */
const config = {
    // Lavalink node list
    nodeList: [
        {
            id       : 'Node 1',
            hostname : 'localhost',
            port     : 2333,
            password : 'youshallnotpass'
        }
    ],

    // Local Lavalink node, downloaded and run by the bot
    localNode: {
        enabled      : false,
        autoRestart  : true,
        downloadLink : 'https://github.com/lavalink-devs/Lavalink/releases/download/4.2.2/Lavalink.jar'
    },

    /**
     * Spotify credentials, needed to play songs from Spotify.
     * https://developer.spotify.com/documentation/web-api
     */
    spotify: {
        clientId     : '',
        clientSecret : ''
    },

    // Bot settings
    bot: {
        // ----- General -----
        name                    : 'Music Disc',
        prefix                  : '+',                  // Text command prefix
        textCommand             : true,                 // Whether to enable text command
        slashCommand            : true,                 // Whether to enable slash command
        status: {
            online              : 'online',             // Status while running normally: 'online' | 'idle' | 'dnd'
            maintenance         : 'idle'                // Status while in maintenance mode (switched on in the web dashboard)
        },
        activity: {
            type                : 0,                    // https://discord.com/developers/docs/topics/gateway-events#activity-object-activity-types
            name                : '+help | music',
            state               : '',                   // Text shown under the name, '' for none
            url                 : ''                    // Streaming type only, a https://twitch.tv/ or https://youtube.com/ URL
        },
        embedsColors: {
            message             : '#FFFFFF',            // Message embed color
            success             : '#FFFFFF',            // Success embed color
            error               : '#FF0000',            // Error embed color
            warning             : '#FFFF00'             // Warning embed color
        },
        i18n: {
            defaultLocale       : 'en-US',
            localePath          : '../../locales'
        },

        // ----- Admins and DJs -----

        /**
         * Bot admin user IDs (string[]), only they may use `command.botAdminCommand`.
         * A member with the Discord Administrator or Manage Guild permission is an admin of that server only.
         */
        admin                   : [],
        clientSecret            : '',                   // Discord client secret, needed by the OAUTH2 login of the web dashboard

        /**
         * How DJs are chosen. Bot and server admins, the users in `dj` and members with `djRoleId` are always DJs.
         *   'STATIC'  : only those users
         *   'DYNAMIC' : also the first user to execute a command
         */
        djMode                  : 'DYNAMIC',
        dj                      : [],                   // DJ user IDs (string[])
        djRoleId                : '',                   // Members with this role are DJs
        djLeave: {
            mode                : 'PLAY',               // 'PLAY' = next DJ on successful /play; 'COOLDOWN' = auto-assign after cooldown
            cooldown            : 5000                  // ms, only used in COOLDOWN mode
        },

        // ----- Playback -----
        volume: {
            default             : 50,
            max                 : 100
        },
        fairQueue               : false,                // Rotate the queue between the users who added songs

        // Max queued songs per user
        maxQueuedSongs: {
            enabled             : true,
            global              : 100,                  // Absolute limit of the queue
            default             : 5,                    // Limit for users without special roles
            djs                 : 10,                   // Limit for DJ role users
            roles               : {}                    // Limits per role ID, for example { '123456789012345678': 10 }
        },

        // ----- Channels -----

        /**
         * Only take text commands from this text channel.
         * Leave empty to take them from every channel.
         */
        specifyMessageChannel   : '',                   // Text channel ID

        /**
         * Only join this voice channel.
         * Leave empty to join any voice channel.
         */
        specifyVoiceChannel     : '',                   // Voice channel ID

        /**
         * Join `specifyVoiceChannel` and wait there once the bot has started.
         * Has no effect while `specifyVoiceChannel` is empty.
         */
        startupAutoJoin         : false,

        // Leave the voice channel when nobody is listening
        autoLeave: {
            enabled             : true,
            cooldown            : 5000                  // ms
        },

        displayVoiceState       : true,                 // Show voice channel updates

        /**
         * Emojis of the voice channel status, one is picked at random each time. Set to [] for none.
         * Custom emojis: '<:name:id>', or '<a:name:id>' for animated ones.
         */
        voiceStatusEmojis       : ['🎵'],

        /**
         * Voice channel status while nothing is playing. Set to '' to turn it off.
         * Standard and custom Discord emojis work in the text.
         */
        voiceStatusIdleText     : '🎵 Use /play to jam!'
    },

    // Command permission settings
    command: {
        /**
         * All commands, ready to copy into the lists below. Only these names count, not the aliases:
         * anything else is reported in the log when the bot starts, and ignored.
         *
         * 'play', 'playfirst', 'playlast', 'search',
         * 'pause', 'resume', 'skip', 'seek', 'stop', 'loop', 'filter', 'volume', 'nowplaying',
         * 'queue', 'move', 'remove', 'shuffle', 'clear',
         * 'join', 'leave', 'dashboard',
         * 'playlist', 'radio',
         * 'ping', 'help', 'language', 'volume-default', 'dj', 'server', 'status', 'nodestatus', 'blacklist'
         *
         * Subcommands, for botAdminCommand, guildAdminCommand and djCommand:
         *
         * 'playlist.save', 'playlist.add', 'playlist.play', 'playlist.list', 'playlist.info', 'playlist.delete', 'playlist.remove-track',
         * 'radio.play', 'radio.list', 'radio.add', 'radio.import', 'radio.remove'
         */

        disableCommand      : [],                       // Turned off, all commands are on by default

        /**
         * Who may use a command. List each one once; a command in several lists asks for the highest of them:
         * botAdminCommand, then guildAdminCommand, then djCommand.
         */
        botAdminCommand     : ['blacklist', 'server'],                          // Only the users in `bot.admin`
        guildAdminCommand   : ['language', 'status', 'volume-default'],         // Admins of the server, and bot admins
        djCommand           : ['dj', 'filter', 'playlist.delete', 'playlist.remove-track', 'radio.import', 'radio.remove'], // DJs and admins

        /**
         * Only the user who requested the current song may use these. The users in `bot.admin` always can.
         * Supported: 'skip', 'seek', 'pause'
         */
        requesterOnly       : ['skip', 'seek', 'pause'],

        /**
         * DJs may use these as well, although they are listed in `requesterOnly`.
         * Supported: 'skip', 'seek', 'pause'
         */
        requesterDjBypass   : ['skip', 'seek', 'pause']
    },

    blacklist: [],                                      // User IDs that may not use the bot (string[])

    // Web dashboard settings
    webDashboard: {
        enabled     : true,
        port        : 33333,
        loginType   : 'USER',                           // 'USER' | 'OAUTH2'

        // USER mode settings
        user: {
            username    : 'admin',
            password    : 'password'
        },

        // OAUTH2 mode settings, which also need `bot.clientSecret` and `bot.admin`
        oauth2: {
            link        : '',
            redirectUri : 'http://localhost:33333/login'
        },

        sessionManager: {
            validTime       : 10 * 60 * 1000,           // Session validity time (ms), 10 minutes
            cleanupInterval : 5 * 60 * 1000             // Timing cleaner time (ms), 5 minutes
        },

        ipBlocker: {
            retryLimit              : 5,                // Maximum number of retries
            unlockTimeoutDuration   : 5 * 60 * 1000,    // Blocking time (ms), 5 minutes
            cleanupInterval         : 5 * 60 * 1000     // Timing cleaner time (ms), 5 minutes
        }
    },

    // SQLite database settings
    database: {
        path    : './data/database.db'                  // Path to SQLite database file
    },

    // Persistent queue storage, restores the queues after a restart
    queuePersistence: {
        enabled : false
    },

    // Saved playlists
    playlist: {
        enabled : true
    },

    // Internet radio stations
    radio: {
        enabled : true
    },

    // Log settings
    logger: {
        level           : 'info',                       // 'error' | 'warn' | 'info' | 'debug'
        retentionDays   : 30                            // Log files older than this are deleted
    }
};

export { config };
