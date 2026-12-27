import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ChatInputCommandInteraction, Message } from 'discord.js';

import { PlaylistCommand } from '../src/commands/PlaylistCommand.js';
import { RadioCommand } from '../src/commands/RadioCommand.js';
import { CommandValidator } from '../src/events/discord/base/CommandValidator.js';
import { cst } from '../src/utils/constants.js';

import type { BaseCommand } from '../src/commands/base/BaseCommand.js';
import type { Bot, CommandConfig, GuildCommandSource } from '../src/@types/index.js';


const makeBot = (command: Partial<CommandConfig>) => ({
    config: { ...cst.config, command: { ...cst.config.command, ...command } },
    i18n: { t: (key: string) => key },
    guildLanguageManager: { get: () => undefined }
}) as unknown as Bot;

/** A member without any permission or role, in a guild without a player */
const member = { permissions: { has: () => false }, roles: { cache: { has: () => false } } };
const client = { lavashark: { getPlayer: () => undefined } };

/** Build a source of the given class with plain properties, its getters included */
const makeSource = (type: typeof Message | typeof ChatInputCommandInteraction, properties: Record<string, unknown>) =>
    Object.create(type.prototype, Object.fromEntries(Object.entries({ member, reply: async () => undefined, ...properties })
        .map(([name, value]) => [name, { value }])));

const textCall = (content: string) => makeSource(Message, { content, author: { id: 'user', username: 'user' } });
const slashCall = (subcommand: string) => makeSource(ChatInputCommandInteraction, {
    user: { id: 'user', username: 'user' },
    options: { getSubcommand: () => subcommand }
});

/** Whether the member may run the call when the entry is restricted to DJs, then to admins */
const isAllowed = async (command: BaseCommand, source: GuildCommandSource, entry: string) => {
    const dj = await CommandValidator.validateDJPermission(
        makeBot({ djCommand: [entry] }), client as never, source, command, 'user', member as never, 'guild');
    const admin = await CommandValidator.validateAdminPermission(
        makeBot({ adminCommand: [entry] }), client as never, source, command, 'user');
    assert.equal(dj.valid, admin.valid);

    return dj.valid;
};

describe('permissions of a subcommand', () => {
    for (const [name, command] of [['playlist', new PlaylistCommand()], ['radio', new RadioCommand()]] as const) {
        it(`holds for +${name} without a subcommand, which lists`, async () => {
            assert.equal(await isAllowed(command, textCall(`+${name}`), `${name}.list`), false);
            assert.equal(await isAllowed(command, textCall(`+${name} LIST`), `${name}.list`), false);
            assert.equal(await isAllowed(command, slashCall('list'), `${name}.list`), false);
        });

        it(`leaves the other calls of +${name} alone`, async () => {
            assert.equal(await isAllowed(command, textCall(`+${name} play name`), `${name}.list`), true);
            assert.equal(await isAllowed(command, slashCall('play'), `${name}.list`), true);
        });
    }
});
