import { LoadType } from '../../@types/index.js';
import { searchWithRetry } from './lavasharkRequest.js';

import type { LavaShark, Player } from 'lavashark';


/**
 * A looked-up track. Spotify, Apple Music and Deezer links give an `UnresolvedTrack`
 * (title, author, duration, uri) that is matched to a playable track only when it is played.
 */
export type LookedUpTrack = Player['queue']['tracks'][number];

/**
 * Whether a looked-up track is a live stream. An unresolved track is never one.
 */
export const isLiveStream = (track: LookedUpTrack): boolean => 'isStream' in track && track.isStream;

/**
 * What the Lavalink node resolved a URL to
 */
export type UrlLookupResult =
    | { status: 'TRACK'; track: LookedUpTrack }
    | { status: 'PLAYLIST'; tracks: LookedUpTrack[] }
    | { status: 'EMPTY' }
    | { status: 'ERROR'; reason: string };

/**
 * Resolve a URL once and classify the result.
 * Keyword search results are treated as empty: a URL never legitimately resolves to one.
 */
export async function lookupUrl(lavashark: LavaShark, url: string): Promise<UrlLookupResult> {
    const result = await searchWithRetry(lavashark, url);
    if (!result) {
        return { status: 'ERROR', reason: 'Lavalink request failed' };
    }

    if (result.loadType === LoadType.ERROR) {
        return { status: 'ERROR', reason: (result as { data?: { message?: string } }).data?.message ?? 'Unknown error' };
    }

    // Lavalink answers `empty` without any track data
    if (result.loadType === LoadType.EMPTY) {
        return { status: 'EMPTY' };
    }

    const tracks = result.tracks ?? [];

    if (result.loadType === LoadType.TRACK && tracks.length > 0) {
        return { status: 'TRACK', track: tracks[0] };
    }

    if (result.loadType === LoadType.PLAYLIST && tracks.length > 0) {
        return { status: 'PLAYLIST', tracks };
    }

    return { status: 'EMPTY' };
}
