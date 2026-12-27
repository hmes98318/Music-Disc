import type { User } from 'discord.js';
import type { Track } from 'lavashark';


/** A user as LavaShark types the requester of a track */
export type Requester = NonNullable<Parameters<Track['setRequester']>[0]>;

/**
 * Hand a user to LavaShark.
 *
 * LavaShark is a CommonJS package, so its declarations load the CommonJS typings of discord.js
 * while this project loads the ESM ones. TypeScript sees two `User` classes, at runtime there is one.
 */
const toRequester = (user: User): Requester => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the same class typed twice, see above
    return user as unknown as Requester;
};

/**
 * The requester of a restored track, of whom only the id and the tag were saved.
 * These are what the bot reads from a requester.
 */
const toRestoredRequester = (id: string, tag: string): Requester => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- a stand-in for the user, see above
    return { id, tag } as unknown as Requester;
};

export { toRequester, toRestoredRequester };
