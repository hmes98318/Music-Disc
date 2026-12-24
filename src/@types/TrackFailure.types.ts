import type { Track } from 'lavashark';


/**
 * What the failure handling keeps on a player
 */
export interface TrackFailureState {
    /** Failed tracks in a row */
    count: number;
    /** The track of the current play whose failure is counted */
    failed: Track | null;
    /** The track that ended last, until the next one starts: its exception can still arrive */
    ended: EndedTrack | null;
}

export interface EndedTrack {
    track: Track;
    /** Whether its failure is counted */
    failed: boolean;
    /** The count before its end */
    count: number;
    /** The last played track before its end */
    lastPlayed: Track | undefined;
}

/**
 * How a track failed: Lavalink reported an exception, it stopped sending audio,
 * or a track that is resolved only when played matched nothing.
 */
export type TrackFailureKind = 'exception' | 'stuck' | 'resolve';

export interface TrackFailureDetail {
    kind: TrackFailureKind;
    /** Lavalink's severity of an exception */
    severity: string | null;
    message: string;
}

/**
 * One failed track, as a shard reports it to the controller
 */
export interface TrackFailure extends TrackFailureDetail {
    /** ISO 8601 */
    at: string;
    guildId: string;
    guildName: string;
    title: string;
    uri: string;
    source: string;
    /** Whether this failure ended the playback */
    aborted: boolean;
}

/** A failure with the shard that reported it */
export interface TrackFailureRecord extends TrackFailure {
    shardId: number;
}

export interface TrackFailureSummary {
    /** Failures since the bot started */
    total: number;
    /** Playbacks ended because of failures since the bot started */
    aborted: number;
    /** The latest failures, newest first */
    items: TrackFailureRecord[];
}

export interface ShardTrackFailureIPCMessage {
    type: 'SHARD_TRACK_FAILURE';
    failure: TrackFailure;
}
