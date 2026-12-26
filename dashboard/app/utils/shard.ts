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

/** The gateway ping of a running shard that reports */
export function shardPing(shard: ShardInfo): string {
    const ping = isShardRunning(shard) && !shard.unresponsive ? (shard.stats?.ping ?? -1) : -1;
    return ping >= 0 ? `${ping} ms` : '-';
}

/** Players as "playing / total" */
export function shardPlayersText(shard: ShardInfo): string {
    if (!isShardRunning(shard) || !shard.stats) return '-';
    return `${shard.stats.players.playing} / ${shard.stats.players.total}`;
}

/** The mark of a table row whose shard needs attention */
export function shardRowClass(shard: ShardInfo): string {
    if (shard.status === 'crashed' || (shard.unresponsive && shard.status !== 'stopped')) return 'row-danger';
    return shard.status === 'ready' ? '' : 'row-warning';
}
