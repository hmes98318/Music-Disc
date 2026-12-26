import { ActivityType, ClientPresenceStatus } from 'discord.js';
import { LoginType, DJModeEnum, AdminModeEnum } from '../@types/index.js';

import type { LogLevel } from '../@types/index.js';


/**
 * Constant values of the bot
 */
export const cst = {
    // Defaults for whatever `config.js` does not set, in the order of `config.js`
    config: {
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

        // Spotify credentials
        spotify: {
            clientId     : null,
            clientSecret : null
        },

        // Bot settings
        bot: {
            // ----- General -----
            name                    : 'Music Disc',
            prefix                  : '+',
            textCommand             : true,
            slashCommand            : true,
            status: {
                online              : ('online' as ClientPresenceStatus),
                maintenance         : ('idle' as ClientPresenceStatus)
            },
            activity: {
                type                : ActivityType.Playing,
                name                : '+help | music',
                state               : undefined,
                url                 : undefined
            },
            embedsColors: {
                message             : '#FFFFFF',
                success             : '#FFFFFF',
                error               : '#FF0000',
                warning             : '#FFFF00'
            },
            i18n: {
                defaultLocale       : 'en-US',
                localePath          : '../../locales'
            },

            // ----- Admins and DJs -----
            adminMode               : AdminModeEnum.DYNAMIC,
            admin                   : [],
            clientSecret            : '',
            djMode                  : DJModeEnum.DYNAMIC,
            dj                      : [],
            djRoleId                : null,
            djLeave: {
                mode                : 'PLAY',
                cooldown            : 5000      // ms
            },

            // ----- Playback -----
            volume: {
                default             : 50,
                max                 : 100
            },
            fairQueue               : false,
            maxQueuedSongs: {
                enabled             : true,
                global              : 100,
                default             : 5,
                djs                 : 50,
                roles               : {}
            },

            // ----- Channels -----
            specifyMessageChannel   : null,     // Text channel ID
            specifyVoiceChannel     : null,     // Voice channel ID
            startupAutoJoin         : false,
            autoLeave: {
                enabled             : true,
                cooldown            : 5000      // ms
            },
            displayVoiceState       : true,
            voiceStatusEmojis       : ['🎵'],
            voiceStatusIdleText     : ''
        },

        // Command permission settings
        command: {
            disableCommand      : [],
            adminCommand        : ['blacklist', 'language', 'server', 'status', 'volume-default'],
            djCommand           : ['dj', 'playlist.delete', 'playlist.remove-track', 'radio.import', 'radio.remove'],
            requesterOnly       : ['skip'],
            requesterDjBypass   : ['skip']
        },

        blacklist: [],

        // Web dashboard settings
        webDashboard: {
            enabled     : true,
            port        : 33333,
            loginType   : ('USER' as LoginType),
            user: {
                username    : 'admin',
                password    : 'password'
            },
            oauth2: {
                link        : '',
                redirectUri : 'http://localhost:33333/login'
            },
            sessionManager: {
                validTime       : 10 * 60 * 1000,           // 10 minutes
                cleanupInterval : 5 * 60 * 1000             // 5 minutes
            },
            ipBlocker: {
                retryLimit              : 5,
                unlockTimeoutDuration   : 5 * 60 * 1000,    // 5 minutes
                cleanupInterval         : 5 * 60 * 1000     // 5 minutes
            }
        },

        database: {
            path    : './data/database.db'
        },

        queuePersistence: {
            enabled : false
        },

        playlist: {
            enabled : true
        },

        radio: {
            enabled : true
        },

        logger: {
            level           : ('info' as LogLevel),
            retentionDays   : 30
        }
    },

    // Buttons of the control panel and queue messages
    button: {
        emoji: {
            play        : '<:w_play:1106270709644271656>',
            pause       : '<:w_pause:1106270708243386428>',
            skip        : '<:w_skip:1106270714664849448>',
            back        : '<:w_back:1106270704049061928>',
            stop        : '<:w_stop:1106272001909346386>',
            loop        : '<:w_loop:1106270705575792681>',
            shuffle     : '<:w_shuffle:1106270712542531624>',
            prev        : '<:w_prev:1153665768093921280>',
            next        : '<:w_next:1153665809990815874>',
            refresh     : '<:w_refresh:1581325993002532934>'
        },
        label: {
            delete      : 'commands:LABEL_DELETE_MESSAGE',
            clear       : 'commands:LABEL_CLEAR_QUEUE'
        }
    },

    logger: {
        logDir      : './logs'
    }
};


/**
 * Music filter config
 * (Filter name all lowercase)
 */
export const filtersConfig = {
    bass: {
        equalizer: [
            0.25,   // 25 Hz
            0.2,    // 40 Hz
            0.1,    // 63 Hz
            0.1,    // 100 Hz
            0.05,   // 160 Hz
            0.0,    // 250 Hz
            -0.05,  // 400 Hz
            -0.1,   // 630 Hz
            0.0,    // 1000 Hz
            0.0,    // 1600 Hz
            0.0,    // 2500 Hz
            0.0,    // 4000 Hz
            0.0,    // 6300 Hz
            0.0,    // 10000 Hz
            0.0     // 16000 Hz
        ]
    },
    karaoke: {
        karaoke: {
            level: 0.8,
            monoLevel: 1.0,
            filterBand: 220.0,
            filterWidth: 100.0,
        }
    },
    lowpass: {
        lowPass: { smoothing: 15 }
    },
    nightcore: {
        equalizer: [
            0.3,   // 25 Hz
            0.3,   // 40 Hz
            0.2,   // 63 Hz
            0.1,   // 100 Hz
            0.0,   // 160 Hz
            0.0,   // 250 Hz
            0.0,   // 400 Hz
            0.0,   // 630 Hz
            0.0,   // 1000 Hz
            0.1,   // 1600 Hz
            0.2,   // 2500 Hz
            0.2,   // 4000 Hz
            0.1,   // 6300 Hz
            -0.1,  // 10000 Hz
            -0.2   // 16000 Hz
        ],
        timescale: { pitch: 1.2, rate: 1.15 },
        tremolo: { depth: 0.2, frequency: 12 }
    },
    soft: {
        equalizer: [
            0.1,   // 25 Hz
            0.1,   // 40 Hz
            0.1,   // 63 Hz
            0.0,   // 100 Hz
            0.0,   // 160 Hz
            0.0,   // 250 Hz
            0.0,   // 400 Hz
            -0.1,  // 630 Hz
            -0.2,  // 1000 Hz
            0.0,   // 1600 Hz
            0.0,   // 2500 Hz
            0.0,   // 4000 Hz
            0.0,   // 6300 Hz
            0.0,   // 10000 Hz
            0.0    // 16000 Hz
        ],
        lowPass: { smoothing: 5 }   // Low-pass filter, smooths the high frequencies
    },
    vaporwave: {
        equalizer: [
            0.2,   // 25 Hz
            0.2,   // 40 Hz
            0.1,   // 63 Hz
            0.0,   // 100 Hz
            -0.1,  // 160 Hz
            -0.1,  // 250 Hz
            0.0,   // 400 Hz
            0.0,   // 630 Hz
            0.1,   // 1000 Hz
            0.2,   // 1600 Hz
            0.3,   // 2500 Hz
            0.2,   // 4000 Hz
            0.1,   // 6300 Hz
            0.0,   // 10000 Hz
            -0.1   // 16000 Hz
        ],
        timescale: { pitch: 0.9, rate: 0.95 },  // Slightly lower pitch and speed
        tremolo: { depth: 0.1, frequency: 6 }
    }
};
