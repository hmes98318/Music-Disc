import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { Collection } from 'discord.js';
import { LavaShark, RepeatMode, Track } from 'lavashark';

import { VoiceStateUpdateEvent } from '../src/events/discord/VoiceStateUpdateEvent.js';


// The package does not export it; the messages of Lavalink are fed to the real handlers of LavaShark
const require = createRequire(import.meta.url);
const Node = require('../node_modules/lavashark/dist/src/lib/Node.js').default;

const settle = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

const makeTrack = (name: string) => new Track({
    encoded: name,
    info: {
        identifier: name, title: name, author: 'a', length: 600_000, position: 0,
        isSeekable: true, isStream: false, uri: `http://test/${name}`, sourceName: 'http'
    }
} as never);

describe('VoiceStateUpdateEvent with the channel left empty and auto leave off', () => {
    /** Play a track with the given repeat mode, let the last member leave and wait past the cooldown */
    const run = async (repeatMode: RepeatMode) => {
        const sent: (string | null)[] = [];
        let onAir: string | null = null;

        const shark = new LavaShark({ nodes: [{ id: 'n', hostname: '127.0.0.1', port: 1, password: 'x' }], sendWS: () => {} });
        const node = Object.create(Node.prototype);
        const send = (type: string, name: string, data: object = {}) => node.message({
            data: JSON.stringify({ op: 'event', type, guildId: 'guild', track: { encoded: name }, ...data })
        });

        node.lavashark = shark;
        node.options = { id: 'n' };
        node.rest = {
            updatePlayer: async (_guild: string, options: { track?: { encoded: string | null } }) => {
                if (!options.track) return;

                const name = options.track.encoded;
                const stopped = onAir;
                onAir = name;
                sent.push(name);
                setTimeout(() => {
                    if (name) send('TrackStartEvent', name);
                    else if (stopped) send('TrackEndEvent', stopped, { reason: 'stopped' });
                }, 5);
            }
        };
        shark.bestNode = async () => node;

        const player = shark.createPlayer({ guildId: 'guild', voiceChannelId: 'voice' });
        await settle();
        player.addTracks(makeTrack('song'), {} as never);
        await player.play();
        await settle();
        player.setRepeatMode(repeatMode);

        const bot = {
            config: { bot: { djMode: 'STATIC', displayVoiceState: false, autoLeave: { enabled: false, cooldown: 10 } }, queuePersistence: { enabled: false } },
            logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
        };
        const client = { lavashark: shark, dashboard: { destroy: async () => {} } };
        const channel = { id: 'voice', members: new Collection([['bot', { user: { id: 'bot', bot: true } }]]) };
        const oldState = { channelId: 'voice', channel, guild: { id: 'guild' }, member: { user: { id: 'user', bot: false } } };

        await new VoiceStateUpdateEvent().execute(bot as never, client as never, oldState as never, { channelId: null } as never);
        await settle(150);

        return { sent, current: player.current?.title ?? null, playing: player.playing };
    };

    for (const [name, repeatMode] of [['one track', RepeatMode.TRACK], ['the queue', RepeatMode.QUEUE]] as const) {
        it(`stops the playback that repeats ${name}`, async () => {
            assert.deepEqual(await run(repeatMode), { sent: ['song', null], current: null, playing: false });
        });
    }
});
