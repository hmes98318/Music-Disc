import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { PlayCommand } from '../src/commands/PlayCommand.js';
import { PlayFirstCommand } from '../src/commands/PlayFirstCommand.js';
import { PlayerSession } from '../src/lib/PlayerSession.js';


describe('a playlist that only partly fits', () => {
    afterEach(() => mock.restoreAll());

    for (const command of [new PlayCommand(), new PlayFirstCommand()]) {
        it(`gets one reply from ${command.constructor.name}, the warning`, async () => {
            const player = {
                playing: true, current: null, setting: { volume: 50 }, queue: { tracks: [], add: () => {} },
                addTracks: () => {}, setVolume: async () => {}, prioritizePlay: async () => {}
            };
            mock.method(PlayerSession, 'ensure', async () => player);

            const replyWarning = mock.fn(async (_bot: unknown, _message: string) => {});
            const replySuccess = mock.fn(async (_bot: unknown, _message: string) => {});
            const member = { voice: { channel: { id: 'voice' } }, permissions: { has: () => false }, roles: { cache: new Map() } };
            const context = {
                guild: { id: 'guild' }, user: { id: 'u' }, sendTyping: async () => {},
                isMessage: () => false, isInteraction: () => true,
                getStringOption: () => 'a playlist',
                getInteraction: () => ({ user: { id: 'u' }, guild: { members: { cache: new Map([['u', member]]) } } }),
                replyWarning, replySuccess, t: (key: string) => key
            };
            const bot = {
                config: { bot: { admin: [], dj: [], djMode: 'DYNAMIC', volume: { default: 50 }, maxQueuedSongs: { enabled: true, global: 100, default: 2, djs: 2, roles: {} } } },
                logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
            };
            const tracks = [1, 2, 3].map(() => ({ setRequester: () => {} }));
            const client = { lavashark: { search: async () => ({ loadType: 'playlist', tracks }) } };

            await command.execute(bot as never, client as never, context as never);

            assert.deepEqual(replyWarning.mock.calls.map((call) => call.arguments[1]), ['commands:MESSAGE_PLAYLIST_PARTIAL']);
            assert.equal(replySuccess.mock.callCount(), 0);
        });
    }
});
