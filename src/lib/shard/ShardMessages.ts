import type {
    ShardStatsIPCMessage,
    ShardSummaryRequestIPCMessage,
    ShardSummaryResponseIPCMessage,
    ShardTrackFailureIPCMessage
} from '../../@types/index.js';


function hasType(message: unknown, type: string): message is { type: string } {
    return typeof message === 'object' && message !== null && (message as { type?: unknown }).type === type;
}

export function isShardStatsMessage(message: unknown): message is ShardStatsIPCMessage {
    return hasType(message, 'SHARD_STATS')
        && typeof (message as ShardStatsIPCMessage).stats === 'object'
        && (message as ShardStatsIPCMessage).stats !== null;
}

export function isShardSummaryRequest(message: unknown): message is ShardSummaryRequestIPCMessage {
    return hasType(message, 'SHARD_SUMMARY_REQUEST')
        && typeof (message as ShardSummaryRequestIPCMessage).requestId === 'string';
}

export function isShardSummaryResponse(message: unknown): message is ShardSummaryResponseIPCMessage {
    return hasType(message, 'SHARD_SUMMARY_RESPONSE')
        && typeof (message as ShardSummaryResponseIPCMessage).requestId === 'string';
}

export function isShardTrackFailureMessage(message: unknown): message is ShardTrackFailureIPCMessage {
    if (!hasType(message, 'SHARD_TRACK_FAILURE')) return false;

    const failure = (message as { failure?: unknown }).failure;
    if (typeof failure !== 'object' || failure === null) return false;

    const fields = failure as Record<string, unknown>;
    return ['at', 'guildId', 'guildName', 'title', 'uri', 'source', 'kind', 'message']
        .every((key) => typeof fields[key] === 'string')
        && typeof fields.aborted === 'boolean';
}
