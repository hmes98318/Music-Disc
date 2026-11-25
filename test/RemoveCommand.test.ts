import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { LavaShark, Track } from 'lavashark';

import { RemoveCommand } from '../src/commands/RemoveCommand.js';


const makeTrack = (name: string) => new Track({
    encoded: name,
    info: {
        identifier: name, title: name, author: 'a', length: 600_000, position: 0,
        isSeekable: true, isStream: false, uri: `http://test/${name}`, sourceName: 'http'
    }
} as never);

describe('RemoveCommand with a range', () => {
    /** Run `remove <from> <to>` on a queue of six tracks */
    const run = async (from: number, to: number) => {
        const shark = new LavaShark({ nodes: [{ id: 'n', hostname: '127.0.0.1', port: 1, password: 'x' }], sendWS: () => {} });
        shark.bestNode = async () => ({ identifier: 'n' }) as never;
        const player = shark.createPlayer({ guildId: 'guild', voiceChannelId: 'voice' });
        for (let i = 1; i <= 6; i++) player.queue.add(makeTrack(`t${i}`));
        player.playing = true;

        const react = mock.fn(async (_emoji: string) => {});
        const context = {
            guild: { id: 'guild' }, args: [String(from), String(to)], language: 'en',
            sendTyping: async () => {}, isMessage: () => true, isInteraction: () => false,
            react, reply: async () => {}, replyError: async () => {}, t: (key: string) => key
        };
        const bot = {
            config: { bot: { embedsColors: { message: '#ffffff', success: '#ffffff', error: '#ffffff' } }, queuePersistence: { enabled: false } },
            i18n: { t: (key: string) => key },
            logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
        };

        await new RemoveCommand().execute(bot as never, { lavashark: shark } as never, context as never);

        return { left: player.queue.tracks.map((track) => track.title).join(' '), reaction: react.mock.calls[0]?.arguments[0] };
    };

    const cases: [number, number, string, string][] = [
        [2, 3, 't1 t4 t5 t6', '👍'],
        [5, 6, 't1 t2 t3 t4', '👍'],
        [4, 4, 't1 t2 t3 t5 t6', '👍'],
        [1, 6, '', '👍'],
        [4, 3, 't1 t2 t3 t4 t5 t6', '❌'],
        [0, 2, 't1 t2 t3 t4 t5 t6', '❌'],
        [5, 7, 't1 t2 t3 t4 t5 t6', '❌']
    ];

    for (const [from, to, left, reaction] of cases) {
        it(`remove ${from} ${to} leaves [${left}]`, async () => {
            assert.deepEqual(await run(from, to), { left, reaction });
        });
    }
});
