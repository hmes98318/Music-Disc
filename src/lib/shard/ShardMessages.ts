import { isRecord } from '../../utils/functions/isRecord.js';

import type {
    ShardStatsIPCMessage,
    ShardSummaryRequestIPCMessage,
    ShardSummaryResponseIPCMessage,
    ShardTrackFailureIPCMessage
} from '../../@types/index.js';


function hasType(message: unknown, type: string): message is Record<string, unknown> {
    return isRecord(message) && message.type === type;
}

export function isShardStatsMessage(message: unknown): message is ShardStatsIPCMessage {
    return hasType(message, 'SHARD_STATS') && isRecord(message.stats);
}

export function isShardSummaryRequest(message: unknown): message is ShardSummaryRequestIPCMessage {
    return hasType(message, 'SHARD_SUMMARY_REQUEST') && typeof message.requestId === 'string';
}

export function isShardSummaryResponse(message: unknown): message is ShardSummaryResponseIPCMessage {
    return hasType(message, 'SHARD_SUMMARY_RESPONSE') && typeof message.requestId === 'string';
}

export function isShardTrackFailureMessage(message: unknown): message is ShardTrackFailureIPCMessage {
    if (!hasType(message, 'SHARD_TRACK_FAILURE')) return false;

    const failure = message.failure;
    if (!isRecord(failure)) return false;

    return ['at', 'guildId', 'guildName', 'title', 'uri', 'source', 'kind', 'message']
        .every((key) => typeof failure[key] === 'string')
        && typeof failure.aborted === 'boolean';
}
