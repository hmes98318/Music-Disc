import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { VolumeDefaultCommand } from '../src/commands/VolumeDefaultCommand.js';


describe('VolumeDefaultCommand', () => {
    for (const input of ['0', '101', 'abc']) {
        it(`refuses ${input}`, async () => {
            const set = mock.fn();
            const replyEphemeralError = mock.fn(async (_bot: unknown, _message: string) => {});
            const context = {
                guild: { id: 'guild' }, guildId: 'guild', args: [input], sendTyping: async () => {},
                isMessage: () => true, isInteraction: () => false, react: async () => {}, replyEphemeralError, t: (key: string) => key
            };
            const bot = {
                config: { bot: { volume: { max: 100, default: 50 } } },
                guildVolumeManager: { set },
                i18n: { t: (key: string) => key },
                logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
            };

            await new VolumeDefaultCommand().execute(bot as never, {} as never, context as never);

            assert.deepEqual(replyEphemeralError.mock.calls.map((call) => call.arguments[1]), ['commands:MESSAGE_VOLUME_DEFAULT_ARGS_ERROR_2']);
            assert.equal(set.mock.callCount(), 0);
        });
    }
});
