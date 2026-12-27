import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { SearchCommand } from '../src/commands/SearchCommand.js';
import { PlayerSession } from '../src/lib/PlayerSession.js';
import { SelectButtonId } from '../src/@types/index.js';


type Listener = (...args: unknown[]) => Promise<void>;

/** Open the selection menu with one player, then let the caller change what the guild has */
async function openMenu(options: { maintenance?: boolean } = {}) {
    const newPlayer = () => ({
        guildId: 'guild', playing: false, setting: { volume: 50 }, queue: { tracks: [] },
        addTracks: mock.fn(), setVolume: async () => {}, play: mock.fn(async () => {})
    });
    const opened = newPlayer();
    const rejoined = newPlayer();
    const ensure = mock.method(PlayerSession, 'ensure', async () => (ensure.mock.callCount() === 0 ? opened : rejoined));

    const listeners = new Map<string, Listener>();
    const menu = {
        createMessageComponentCollector: () => ({ on: (name: string, listener: Listener) => listeners.set(name, listener) }),
        edit: mock.fn(async (_payload: unknown) => {})
    };
    const member = { voice: { channel: { id: 'voice' } } };
    const guild = { members: { cache: new Map([['u', member]]) } };
    const context = {
        guildId: 'guild', member, user: { id: 'u' }, sendTyping: async () => {},
        isMessage: () => false, isInteraction: () => true,
        getStringOption: () => 'a song',
        getInteraction: () => ({ user: { id: 'u' }, guild, member }),
        reply: async () => menu, t: (key: string) => key
    };
    const bot = {
        config: { bot: { admin: ['u'], dj: [], volume: { default: 50 }, maxQueuedSongs: { enabled: false }, embedsColors: { success: '#FFFFFF', error: '#FF0000' } } },
        maintenanceManager: { isEnabled: () => options.maintenance ?? false },
        logger: { child: () => ({ error: () => {} }) }
    };
    const tracks = [1, 2].map((n) => ({ uri: `uri-${n}`, title: `track ${n}`, duration: { label: '00:10' } }));
    const getPlayer = mock.fn((): unknown => opened);
    const client = { lavashark: { search: async () => ({ loadType: 'search', tracks }), getPlayer } };

    await new SearchCommand().execute(bot as never, client as never, context as never);

    const interaction = { customId: SelectButtonId.Music, values: ['uri-2'], user: { id: 'u' }, guild, member, deferUpdate: mock.fn(async () => {}) };

    const collect = listeners.get('collect');
    assert.ok(collect, 'The menu has no collector');

    return { opened, rejoined, ensure, getPlayer, menu, interaction, select: () => collect(interaction) };
}

describe('a selection from the search menu', () => {
    afterEach(() => mock.restoreAll());

    it('uses the player of the guild while it is there', async () => {
        const menu = await openMenu();

        await menu.select();

        assert.equal(menu.ensure.mock.callCount(), 1);
        assert.equal(menu.opened.addTracks.mock.callCount(), 1);
    });

    it('joins again when that player is gone', async () => {
        const menu = await openMenu();
        menu.getPlayer.mock.mockImplementation(() => undefined);

        await menu.select();

        assert.equal(menu.opened.addTracks.mock.callCount(), 0);
        assert.equal(menu.rejoined.addTracks.mock.callCount(), 1);
        assert.equal(menu.rejoined.play.mock.callCount(), 1);
    });

    it('is left to the interaction handler during maintenance', async () => {
        const menu = await openMenu({ maintenance: true });

        await menu.select();

        assert.equal(menu.interaction.deferUpdate.mock.callCount(), 0);
        assert.equal(menu.opened.addTracks.mock.callCount(), 0);
    });
});
