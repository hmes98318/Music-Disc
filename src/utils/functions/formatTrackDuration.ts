/**
 * Label shown instead of a length for live streams, which have none
 */
export const LIVE_STREAM_LABEL = 'LIVE';

/**
 * The part of a LavaShark track that decides how its length is shown.
 * Unresolved tracks have no `isStream`.
 */
interface DurationLabelSource {
    duration: { label: string };
    isStream?: boolean;
}

/**
 * Get the length label of a track.
 * A live stream has no length, Lavalink reports the largest integer for it,
 * so it shows {@link LIVE_STREAM_LABEL} instead of that number.
 */
export function formatTrackDuration(track: DurationLabelSource): string {
    return track.isStream ? LIVE_STREAM_LABEL : track.duration.label;
}
