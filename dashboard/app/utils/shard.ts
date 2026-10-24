import type { ShardInfo } from '~/composables/useApi';

/** The process is up, so the numbers it reported are current */
export function isShardRunning(shard: ShardInfo): boolean {
    return shard.status === 'ready' || shard.status === 'reconnecting';
}

/** Whether there is anything to stop */
export function canStopShard(shard: ShardInfo): boolean {
    return shard.status !== 'stopped' && shard.status !== 'crashed' && shard.status !== 'stopping';
}

/** Players that a stop or restart of the shard ends */
export function shardPlayers(shard: ShardInfo): number {
    return isShardRunning(shard) ? (shard.stats?.players.total ?? 0) : 0;
}
