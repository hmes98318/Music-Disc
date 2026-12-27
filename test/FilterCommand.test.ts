import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it, mock } from 'node:test';

import i18next from 'i18next';

import { FilterCommand } from '../src/commands/FilterCommand.js';
import { SelectButtonId } from '../src/@types/index.js';


const rejection = new Error('Following filters are disabled in the config: equalizer');

/** Run `filter` against a player whose node rejects every filter update */
const run = async (args: string[]) => {
    const player = { playing: true, filters: { set: async () => { throw rejection; }, clear: async () => { throw rejection; } } };
    const collector = Object.assign(new EventEmitter(), { stop: mock.fn() });
    const menu = {
        createMessageComponentCollector: () => collector,
        edit: mock.fn(async (_message: { embeds: { toJSON?: () => unknown }[] }) => {})
    };
    const logged = mock.fn((_message: string, _error: unknown) => {});
    const context = {
        guild: { id: 'guild' }, user: { id: 'user' }, args, language: 'en-US',
        isMessage: () => true, isInteraction: () => false, sendTyping: async () => {}, t: (key: string) => key,
        react: mock.fn(async (_emoji: string) => {}),
        reply: mock.fn(async (_message: unknown) => menu),
        replyError: mock.fn(async (_bot: unknown, _message: string) => {})
    };
    const bot = {
        config: { bot: { embedsColors: { message: '#FFFFFF', error: '#FF0000', success: '#00FF00' } } },
        logger: { child: () => ({ error: logged, warn: () => {} }) }
    };

    await new FilterCommand().execute(bot as never, { lavashark: { getPlayer: () => player } } as never, context as never);

    return { context, collector, menu, logged };
};

describe('FilterCommand when the node rejects the filters', () => {
    mock.method(i18next, 't', (key: string) => key);

    for (const effect of ['bass', 'clear']) {
        it(`reports an error instead of success for ${effect}`, async () => {
            const { context, logged } = await run([effect]);

            assert.equal(context.react.mock.callCount(), 0);
            assert.equal(context.reply.mock.callCount(), 0);
            assert.deepEqual(context.replyError.mock.calls.map((call) => call.arguments[1]), ['events:ERROR_COMMAND_EXECUTION']);
            assert.equal(logged.mock.calls[0]?.arguments[1], rejection);
        });

        it(`reports an error in the select menu for ${effect}`, async () => {
            const { context, collector, menu, logged } = await run([]);
            const deferUpdate = mock.fn(async () => {});

            collector.emit('collect', { customId: SelectButtonId.Filter, values: [effect], deferUpdate });
            await new Promise((resolve) => setImmediate(resolve));

            assert.equal(deferUpdate.mock.callCount(), 1);
            assert.equal(context.react.mock.callCount(), 0);
            assert.equal(menu.edit.mock.callCount(), 1);
            assert.match(JSON.stringify(menu.edit.mock.calls[0]?.arguments[0].embeds), /ERROR_COMMAND_EXECUTION/);
            assert.equal(logged.mock.calls[0]?.arguments[1], rejection);
            assert.equal(collector.stop.mock.callCount(), 1);
        });
    }
});
