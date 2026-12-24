import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { SeekCommand } from '../src/commands/SeekCommand.js';


describe('SeekCommand on a live stream', () => {
    it('says it cannot be seeked', async () => {
        const seek = mock.fn(async (_position: number) => {});
        const player = { playing: true, current: { isStream: true, duration: { value: 0, label: '' } }, seek };
        const replyEphemeralError = mock.fn(async (_bot: unknown, _message: string) => {});
        const context = {
            guild: { id: 'guild' }, args: ['1m'], sendTyping: async () => {},
            isMessage: () => false, isInteraction: () => false, replyEphemeralError, t: (key: string) => key
        };
        const bot = { config: { command: { requesterOnly: [] } }, logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) } };

        await new SeekCommand().execute(bot as never, { lavashark: { getPlayer: () => player } } as never, context as never);

        assert.deepEqual(replyEphemeralError.mock.calls.map((call) => call.arguments[1]), ['commands:ERROR_SEEK_LIVE']);
        assert.equal(seek.mock.callCount(), 0);
    });
});
