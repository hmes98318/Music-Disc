import type { NodeStatus } from '~/composables/useApi';
import type { INodeInfo, INodeStats } from '~/types/Node.types';
import type { StatusTone } from '~/types/StatusDot.types';

/** The node states of LavaShark, in the order of their numbers */
const NODE_STATES = ['connecting', 'connected', 'disconnected', 'reconnecting'] as const;

export function isNodeConnected(node: NodeStatus): boolean {
    return NODE_STATES[node.state] === 'connected';
}

export function nodeTone(node: NodeStatus): StatusTone {
    const state = NODE_STATES[node.state];
    if (state === 'connected') return 'online';
    return state === 'connecting' || state === 'reconnecting' ? 'warning' : 'danger';
}

/** Locale key of the state name */
export function nodeStateKey(node: NodeStatus): string {
    return `nodes.state.${NODE_STATES[node.state] ?? 'unknown'}`;
}

export function nodeInfo(node: NodeStatus): INodeInfo {
    return (node.info ?? {}) as INodeInfo;
}

/** A node that is not connected has no current numbers */
export function nodeStats(node: NodeStatus): INodeStats {
    return (isNodeConnected(node) ? (node.stats ?? {}) : {}) as INodeStats;
}

export function nodePing(node: NodeStatus): string {
    return isNodeConnected(node) && node.ping >= 0 ? `${node.ping} ms` : '-';
}

export function nodePlayers(node: NodeStatus): string {
    const stats = nodeStats(node);
    return stats.players === undefined ? '-' : `${stats.playingPlayers ?? 0} / ${stats.players}`;
}

/** A load of 0–1 as a percentage */
export function formatLoad(load: number | undefined): string {
    return load === undefined ? '-' : `${(load * 100).toFixed(1)}%`;
}

export function nodeMemoryPercent(node: NodeStatus): number | undefined {
    const memory = nodeStats(node).memory;
    if (!memory?.used || !memory.reservable) return undefined;
    return Math.round((memory.used / memory.reservable) * 100);
}
