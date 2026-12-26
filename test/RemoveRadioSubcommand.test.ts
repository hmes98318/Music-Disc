import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { RemoveRadioSubcommand } from '../src/commands/radio/RemoveRadioSubcommand.js';


describe('radio remove of an unknown station', () => {
    /** What the user is told, for a server with these saved stations */
    const reply = async (stations: string[]) => {
        const replyEphemeralError = mock.fn(async (_bot: unknown, _message: string) => {});
        const command = {
            guild: { id: 'guild' }, isMessage: () => false, getStringOption: () => 'nope',
            replyEphemeralError, t: (key: string) => key
        };
        const radioStationManager = { remove: () => false, list: () => stations.map((name) => ({ name })) };

        await new RemoveRadioSubcommand().execute({ bot: {}, command, radioStationManager } as never);

        return replyEphemeralError.mock.calls.map((call) => call.arguments[1]);
    };

    it('says there are none when none is saved', async () => {
        assert.deepEqual(await reply([]), ['commands:ERROR_RADIO_NO_STATIONS']);
    });

    it('names saved stations otherwise', async () => {
        assert.deepEqual(await reply(['jazz']), ['commands:ERROR_RADIO_NO_MATCH']);
    });
});
