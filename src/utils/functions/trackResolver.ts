import { createRequire } from 'node:module';

import {
    decodeTracksWithRetry,
    decodeTrackWithRetry,
    searchWithRetry,
    sleep,
} from './lavasharkRequest.js';

import type { LavaShark, Track } from 'lavashark';
import type UnresolvedTrackModule from 'lavashark/typings/src/lib/queue/UnresolvedTrack.js';
import type { LookedUpTrack } from './lookupUrl.js';


// LavaShark does not export this class from its package root, and its player only
// builds instances of this exact class, so it is loaded from the package itself
const require = createRequire(import.meta.url);
const { default: UnresolvedTrack } =
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- `require` is untyped, the path is the module of these typings
    require('lavashark/dist/src/lib/queue/UnresolvedTrack.js') as typeof UnresolvedTrackModule;

// Lavalink nodes rate-limit REST calls (HTTP 429), so per-track lookups are paced
const TRACK_REQUEST_DELAY_MS = 400;

/**
 * Persisted track data that can be turned back into a playable track
 */
export interface StoredTrack {
    encoded?: string | null;
    url?: string | null;
    title?: string | null;
    author?: string | null;
    identifier?: string | null;
    durationMs?: number | null;
}

export interface ResolveOptions {
    /**
     * Allow matching by title and author, either as a last-resort search or when
     * the player reaches a track saved without an encoded string.
     * Disable it for live streams, where a title search would match unrelated videos.
     * Defaults to `true`.
     */
    titleSearch?: boolean;
}

export interface ResolveManyOptions extends ResolveOptions {
    /** Stop resolving once this many tracks were resolved. Defaults to no limit. */
    limit?: number;
    /** Stop looking up entries once aborted. The remaining entries count as skipped. */
    signal?: AbortSignal;
    /**
     * Called with each track as soon as it is resolved, in input order.
     * The next lookup waits until the returned promise settles.
     */
    onResolved?: (resolved: ResolvedTrack) => void | Promise<void>;
}

export interface ResolvedTrack {
    /** Position of the track in the input list */
    index: number;
    track: LookedUpTrack;
}

export interface ResolveManyResult {
    resolved: ResolvedTrack[];
    /** Entries that were looked up but could not be resolved */
    unresolved: number;
    /** Entries that were not looked up because `limit` was reached or `signal` was aborted */
    skipped: number;
}

type MutableTrack = {
    -readonly [K in 'author' | 'duration' | 'identifier' | 'title' | 'uri']: Track[K];
};


/**
 * Resolve one stored track into a playable track.
 * Tries the saved encoded string first, then the URL, then a title search,
 * and restores the saved display metadata on the result.
 *
 * @returns The playable track, or `null` when every lookup failed
 */
export async function resolveStoredTrack(
    lavashark: LavaShark,
    stored: StoredTrack,
    options: ResolveOptions = {},
): Promise<Track | null> {
    const track = await findTrack(lavashark, stored, options);
    return track ? applyStoredMetadata(track, stored) : null;
}

/**
 * Resolve many stored tracks in order.
 * Saved encoded strings are decoded in a single request. Entries saved without one
 * (Spotify, Apple Music and Deezer links) need no request: the player matches each
 * of them when its turn comes. Anything else falls back to paced per-track lookups.
 * `onResolved` hands each track over as soon as it is ready, so the caller does not
 * wait for the whole list.
 */
export async function resolveStoredTracks(
    lavashark: LavaShark,
    entries: StoredTrack[],
    options: ResolveManyOptions = {},
): Promise<ResolveManyResult> {
    const limit = options.limit ?? Infinity;
    const decoded = await decodeEncodedTracks(lavashark, entries);

    const resolved: ResolvedTrack[] = [];
    let unresolved = 0;
    let skipped = 0;

    for (const [index, stored] of entries.entries()) {
        if (resolved.length >= limit || options.signal?.aborted) {
            skipped++;
            continue;
        }

        // Neither kind needs a request, so there is nothing to pace
        const decodedTrack = decoded.get(index);
        const readyTrack = decodedTrack
            ? applyStoredMetadata(decodedTrack, stored)
            : createDeferredTrack(lavashark, stored, options);
        if (readyTrack) {
            const item = { index, track: readyTrack };
            resolved.push(item);
            await options.onResolved?.(item);
            continue;
        }

        const track = await resolveStoredTrack(lavashark, stored, options);

        // The lookup takes a while: the caller may have given up on the list meanwhile
        if (options.signal?.aborted) {
            skipped++;
            continue;
        }

        if (track) {
            const item = { index, track };
            resolved.push(item);
            await options.onResolved?.(item);
        } else {
            unresolved++;
        }

        // Pace after the hand-over so a caller can start playing before the wait
        await sleep(TRACK_REQUEST_DELAY_MS);
    }

    return { resolved, unresolved, skipped };
}

/**
 * Build a track that the player matches when it is about to play it, the same way
 * `/play` queues Spotify, Apple Music and Deezer links. Such tracks are the ones
 * saved without an encoded string.
 *
 * @returns The deferred track, or `null` when the entry has to be looked up instead
 */
function createDeferredTrack(
    lavashark: LavaShark,
    stored: StoredTrack,
    options: ResolveOptions,
): InstanceType<typeof UnresolvedTrack> | null {
    const url = stored.url?.trim();
    const title = stored.title?.trim();
    const author = stored.author?.trim();
    if (stored.encoded?.trim() || options.titleSearch === false || !url || !title || !author) {
        return null;
    }

    return new UnresolvedTrack(lavashark, title, author, stored.durationMs ?? 0, url);
}

/**
 * Format milliseconds as a duration label (mirrors LavaShark's formatTime)
 */
function formatDurationLabel(milliseconds: number): string {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    let label = '';
    if (days > 0) {
        label += `${days}d `;
    }
    if (hours % 24 > 0) {
        label += `${(hours % 24).toString().padStart(2, '0')}:`;
    }
    label += `${(minutes % 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;

    return label;
}

/**
 * Decode every entry that carries an encoded string in one request
 *
 * @returns Decoded tracks keyed by entry index; empty when the request failed
 */
async function decodeEncodedTracks(
    lavashark: LavaShark,
    entries: StoredTrack[],
): Promise<Map<number, Track>> {
    const encodedEntries = [...entries.entries()]
        .map(([index, stored]) => ({ index, encoded: stored.encoded?.trim() ?? '' }))
        .filter(({ encoded }) => encoded !== '');

    const decodedByIndex = new Map<number, Track>();
    if (encodedEntries.length === 0) {
        return decodedByIndex;
    }

    const decoded = await decodeTracksWithRetry(
        lavashark,
        encodedEntries.map(({ encoded }) => encoded),
    );
    if (decoded?.length !== encodedEntries.length) {
        return decodedByIndex;
    }

    for (const [position, { index }] of encodedEntries.entries()) {
        decodedByIndex.set(index, decoded[position]);
    }

    return decodedByIndex;
}

/**
 * Look up a stored track: encoded string, then URL, then title search
 */
async function findTrack(
    lavashark: LavaShark,
    stored: StoredTrack,
    options: ResolveOptions,
): Promise<Track | null> {
    const encoded = stored.encoded?.trim();
    if (encoded) {
        const decoded = await decodeTrackWithRetry(lavashark, encoded);
        if (decoded) {
            return decoded;
        }
    }

    const url = stored.url?.trim();
    if (url) {
        const track = await searchFirstTrack(lavashark, url);
        if (track) {
            return track;
        }
    }

    const title = stored.title?.trim();
    if (title && options.titleSearch !== false) {
        const author = stored.author?.trim();
        // LavaShark searches YouTube for a query that is not a URL, adding the prefix itself
        return searchFirstTrack(lavashark, author ? `${title} ${author}` : title);
    }

    return null;
}

/**
 * Search and return the first playable track of the result
 */
async function searchFirstTrack(lavashark: LavaShark, query: string): Promise<Track | null> {
    const result = await searchWithRetry(lavashark, query);
    if (!result || !Array.isArray(result.tracks)) {
        return null;
    }

    const track = result.tracks[0];
    return track && 'encoded' in track ? track : null;
}

/**
 * Restore the saved display metadata so names are never replaced by
 * whatever a fallback lookup returned
 */
function applyStoredMetadata(track: Track, stored: StoredTrack): Track {
    // LavaShark types these fields as readonly although its track model is
    // writable. The stored values are trusted local data.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the readonly fields are writable, see above
    const mutableTrack = track as unknown as MutableTrack;

    if (stored.title) mutableTrack.title = stored.title;
    if (stored.author) mutableTrack.author = stored.author;
    if (stored.url) mutableTrack.uri = stored.url;
    if (stored.identifier) mutableTrack.identifier = stored.identifier;
    // A live stream has no length, whatever was saved for it
    if (!track.isStream && typeof stored.durationMs === 'number' && stored.durationMs > 0) {
        mutableTrack.duration = {
            label: formatDurationLabel(stored.durationMs),
            value: stored.durationMs,
        };
    }

    return track;
}
