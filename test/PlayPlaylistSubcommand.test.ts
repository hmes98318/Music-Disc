import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { PlayPlaylistSubcommand } from '../src/commands/playlist/PlayPlaylistSubcommand.js';
import { PlayerSession } from '../src/lib/PlayerSession.js';
import { PlaylistSession } from '../src/lib/PlaylistSession.js';


describe('a playlist that cannot start to play', () => {
    afterEach(() => mock.restoreAll());

    for (const [name, isMessage] of [['slash', false], ['text', true]] as const) {
        it(`of a ${name} command ends with the error, not with a load result`, async () => {
            const player = {
                guildId: 'guild', playing: false, current: null, setting: { volume: 50 }, queue: { tracks: [] }
            };
            mock.method(PlayerSession, 'ensure', async () => player);
            const release = mock.method(PlayerSession, 'releaseIfIdle', async () => {});
            // What a failed start does: the reply, then destroying the player, which cancels the load
            const start = mock.method(PlayerSession, 'startPlayback', async () => {
                PlaylistSession.cancel(player as never);
                return false;
            });

            const progress = { edit: mock.fn(async () => {}), delete: mock.fn(async () => {}) };
            const addTracks = mock.fn();
            const context = {
                bot: {
                    config: { bot: { admin: ['u'], dj: [], maxQueuedSongs: { enabled: false }, embedsColors: { message: '#FFFFFF' } }, queuePersistence: { enabled: false } },
                    i18n: { t: (key: string) => key },
                    logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
                },
                client: { lavashark: {} },
                command: {
                    guild: { id: 'guild' }, user: { id: 'u' }, member: { voice: { channel: { id: 'voice' } } },
                    getStringOption: () => 'mix', args: ['play', 'mix'], isMessage: () => isMessage,
                    reply: async () => progress
                },
                playlistManager: {
                    // Saved without an encoded string, so no node is asked before the track is played
                    getPlaylist: () => ({
                        name: 'mix',
                        tracks: [1, 2].map((n) => ({ url: `http://test/${n}`, title: `t${n}`, author: 'a', duration: 1000 }))
                    })
                }
            };
            Object.assign(player, { addTracks, queue: { tracks: [], add: addTracks } });

            await new PlayPlaylistSubcommand().execute(context as never);

            assert.equal(start.mock.callCount(), 1);
            assert.equal(addTracks.mock.callCount(), 1);
            assert.equal(progress.edit.mock.callCount(), 0);
            assert.equal(progress.delete.mock.callCount(), isMessage ? 1 : 0);
            assert.equal(release.mock.callCount(), 0);
        });
    }
});
