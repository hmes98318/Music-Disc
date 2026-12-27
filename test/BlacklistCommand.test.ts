import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { BlacklistCommand } from '../src/commands/BlacklistCommand.js';


const CALLER = '111111111111111111';
const BOT_ADMIN = '222222222222222222';
const OTHER = '333333333333333333';

/** Run `+blacklist add <userId>` as `CALLER` and report what was stored and answered */
const add = async (userId: string) => {
    const store = mock.fn((_userId: string, _createdBy: string) => true);
    const replies: string[] = [];
    const reply = async (_bot: unknown, message: string) => {
        replies.push(message);
    };
    const context = {
        args: ['add', userId], user: { id: CALLER }, sendTyping: async () => {},
        isMessage: () => true, isInteraction: () => false, getMessage: () => ({ mentions: { users: { first: () => undefined } } }),
        replySuccess: reply, replyEphemeralError: reply, t: (key: string) => key
    };
    const bot = {
        config: { bot: { admin: [BOT_ADMIN] } },
        blacklistManager: { add: store },
        logger: { child: () => ({ error: (_message: string, error: unknown) => { throw error; } }) }
    };

    await new BlacklistCommand().execute(bot as never, {} as never, context as never);

    return { stored: store.mock.calls.map((call) => call.arguments[0]), replies };
};

describe('BlacklistCommand', () => {
    for (const [who, userId] of [['the caller', CALLER], ['a bot admin', BOT_ADMIN]] as const) {
        it(`refuses to add ${who}`, async () => {
            assert.deepEqual(await add(userId), { stored: [], replies: ['commands:MESSAGE_BLACKLIST_PROTECTED'] });
        });
    }

    it('adds any other user', async () => {
        assert.deepEqual(await add(OTHER), { stored: [OTHER], replies: ['commands:MESSAGE_BLACKLIST_ADDED'] });
    });
});
