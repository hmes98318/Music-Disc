import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ChatInputCommandInteraction, Message, PermissionFlagsBits } from 'discord.js';

import { PlaylistCommand } from '../src/commands/PlaylistCommand.js';
import { RadioCommand } from '../src/commands/RadioCommand.js';
import { CommandValidator } from '../src/events/discord/base/CommandValidator.js';
import { PermissionManager } from '../src/lib/PermissionManager.js';
import { cst } from '../src/utils/constants.js';

import type { BaseCommand } from '../src/commands/base/BaseCommand.js';
import type { Bot, CommandConfig, GuildCommandSource } from '../src/@types/index.js';


const makeBot = (command: Partial<CommandConfig>, admin: string[] = []) => ({
    config: {
        ...cst.config,
        bot: { ...cst.config.bot, admin },
        command: { ...cst.config.command, ...command }
    },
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
        makeBot({ guildAdminCommand: [entry] }), client as never, source, command, 'user');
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

describe('admin permissions', () => {
    /** A member with one of the Discord permissions that make a server admin */
    const serverAdmin = (permission: bigint) => ({ permissions: { has: (asked: bigint) => asked === permission } });

    const errorFor = (command: Partial<CommandConfig>, user: object, admin: string[] = []) =>
        PermissionManager.getAdminError(makeBot(command, admin), ['name'], 'user', user as never);

    const botOnly = { botAdminCommand: ['name'], guildAdminCommand: [] };
    const guild = { botAdminCommand: [], guildAdminCommand: ['name'] };

    it('gives a server admin the server commands only', () => {
        for (const permission of [PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild]) {
            assert.equal(errorFor(guild, serverAdmin(permission)), null);
            assert.equal(errorFor(botOnly, serverAdmin(permission)), 'events:ERROR_REQUIRE_BOT_ADMIN');
        }
    });

    it('gives a bot admin both kinds in every server', () => {
        assert.equal(errorFor(guild, member, ['user']), null);
        assert.equal(errorFor(botOnly, member, ['user']), null);
    });

    it('refuses a plain member both kinds', () => {
        assert.equal(errorFor(guild, member), 'events:ERROR_REQUIRE_ADMIN');
        assert.equal(errorFor(botOnly, member), 'events:ERROR_REQUIRE_BOT_ADMIN');
    });

    it('asks for a bot admin when a command is listed in both', () => {
        const both = { botAdminCommand: ['name'], guildAdminCommand: ['name'] };

        assert.equal(errorFor(both, serverAdmin(PermissionFlagsBits.Administrator)), 'events:ERROR_REQUIRE_BOT_ADMIN');
    });

    it('keeps the global commands of the default settings from server admins', () => {
        const bot = makeBot({});
        const owner = serverAdmin(PermissionFlagsBits.Administrator) as never;

        for (const name of ['blacklist', 'server']) {
            assert.equal(PermissionManager.getAdminError(bot, [name], 'user', owner), 'events:ERROR_REQUIRE_BOT_ADMIN', name);
        }
        for (const name of ['language', 'status', 'volume-default']) {
            assert.equal(PermissionManager.getAdminError(bot, [name], 'user', owner), null, name);
        }
    });
});
