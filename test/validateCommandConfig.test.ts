import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CommandRegistry } from '../src/commands/base/CommandRegistry.js';
import { registerAllCommands } from '../src/commands/index.js';
import { cst } from '../src/utils/constants.js';
import { validateCommandConfig } from '../src/utils/functions/validateCommandConfig.js';

import type { Bot, CommandConfig } from '../src/@types/index.js';


const bot = {
    config: cst.config,
    i18n: { t: (key: string) => key },
    lang: { languages: ['en-US'], get: () => undefined }
} as unknown as Bot;

const registry = new CommandRegistry();
registerAllCommands(registry, bot);

const validate = (settings: Partial<CommandConfig>) => validateCommandConfig(
    { disableCommand: [], botAdminCommand: [], guildAdminCommand: [], djCommand: [], requesterOnly: [], requesterDjBypass: [], ...settings },
    registry,
    bot
);

describe('validateCommandConfig', () => {
    it('accepts the default settings', () => {
        const { config, errors } = validateCommandConfig(cst.config.command, registry, bot);

        assert.deepEqual(errors, []);
        assert.deepEqual(config, cst.config.command);
    });

    it('drops aliases, unknown names and names in another case', () => {
        for (const setting of ['disableCommand', 'botAdminCommand', 'guildAdminCommand', 'djCommand'] as const) {
            const { config, errors } = validate({ [setting]: ['vdef', 'skip', 'nothing', 'Play'] });

            assert.deepEqual(config[setting], ['skip']);
            assert.deepEqual(errors, [
                { setting, entry: 'vdef', reason: 'not a command name, use "volume-default"' },
                { setting, entry: 'nothing', reason: 'unknown command' },
                { setting, entry: 'Play', reason: 'not a command name, use "play"' }
            ]);
        }
    });

    it('takes subcommands in the permission settings only, under the name of their command', () => {
        const entries = ['playlist.delete', 'pl.delete', 'playlist.nothing', 'playlist.delete.more', 'play.now'];

        const permissions = validate({ djCommand: entries });
        assert.deepEqual(permissions.config.djCommand, ['playlist.delete']);
        assert.deepEqual(permissions.errors.map((error) => error.reason), [
            'not a command name, use "playlist"', 'unknown subcommand', 'unknown subcommand', 'unknown subcommand'
        ]);

        const disabled = validate({ disableCommand: ['playlist.delete'] });
        assert.deepEqual(disabled.config.disableCommand, []);
        assert.equal(disabled.errors[0]?.reason, 'a subcommand cannot be turned off');
    });

    it('takes only skip, seek and pause in the requester settings', () => {
        for (const setting of ['requesterOnly', 'requesterDjBypass'] as const) {
            const { config, errors } = validate({ [setting]: ['skip', 'seek', 'pause', 's', 'stop'] });

            assert.deepEqual(config[setting], ['skip', 'seek', 'pause']);
            assert.deepEqual(errors.map((error) => error.reason), [
                'not a command name, use "skip"', 'only skip, seek, pause can be listed'
            ]);
        }
    });

    it('keeps the restriction of a disabled command', () => {
        const { config, errors } = validate({ disableCommand: ['clear'], guildAdminCommand: ['clear'] });

        assert.deepEqual(errors, []);
        assert.deepEqual(config.guildAdminCommand, ['clear']);
    });

    it('keeps an entry of several permission settings only where it asks for the most', () => {
        const { config, errors } = validate({
            botAdminCommand: ['clear'],
            guildAdminCommand: ['clear', 'stop'],
            djCommand: ['clear', 'stop', 'playlist.delete']
        });

        assert.deepEqual(config.botAdminCommand, ['clear']);
        assert.deepEqual(config.guildAdminCommand, ['stop']);
        assert.deepEqual(config.djCommand, ['playlist.delete']);
        assert.deepEqual(errors, [
            { setting: 'guildAdminCommand', entry: 'clear', reason: 'already listed in botAdminCommand' },
            { setting: 'djCommand', entry: 'clear', reason: 'already listed in botAdminCommand' },
            { setting: 'djCommand', entry: 'stop', reason: 'already listed in guildAdminCommand' }
        ]);
    });
});
