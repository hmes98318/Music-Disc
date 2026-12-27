import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { GatewayInfo, ShardInfo, ShardOperation, ShardOperationResult } from '~/composables/useApi';

/** How often the state is read while an operation is running */
const FOLLOW_INTERVAL_MS = 2_000;
/** A rolling restart of many shards takes minutes; stop following after this long */
const FOLLOW_LIMIT_MS = 10 * 60 * 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Shard management store.
 * Holds what GET /api/shards reports and starts the operations: restart, stop and rolling restart.
 * After an operation is accepted the state is read faster until nothing is changing any more.
 */
export const useShardsStore = defineStore('shards', () => {
    const items = ref<ShardInfo[]>([]);
    const gateway = ref<GatewayInfo | null>(null);
    const queuePersistence = ref(false);
    const operation = ref<ShardOperation | null>(null);
    const loading = ref(true);
    const error = ref('');
    /** A request to start an operation is on its way */
    const requesting = ref(false);
    let following = false;

    const readyCount = computed(() => items.value.filter((shard) => shard.status === 'ready' && !shard.unresponsive).length);

    /** An operation runs or a shard is on its way up or down: nothing else can be started */
    const busy = computed(
        () =>
            requesting.value ||
            operation.value?.state === 'running' ||
            items.value.some((shard) => shard.status === 'starting' || shard.status === 'stopping'),
    );

    async function fetch(): Promise<void> {
        // Only show the full-page loader on the very first fetch
        if (items.value.length === 0) loading.value = true;

        try {
            const api = useApi();
            const result = await api.getShards();
            items.value = result.items;
            gateway.value = result.gateway;
            queuePersistence.value = result.queuePersistence.enabled;
            operation.value = result.operation;
            error.value = '';
        } catch {
            error.value = 'Failed to load shards.';
        } finally {
            loading.value = false;
        }
    }

    /** Read the state every few seconds until the operation is over */
    async function follow(): Promise<void> {
        if (following) return;
        following = true;

        const end = Date.now() + FOLLOW_LIMIT_MS;
        try {
            do {
                await sleep(FOLLOW_INTERVAL_MS);
                await fetch();
            } while (busy.value && Date.now() < end);
        } finally {
            following = false;
        }
    }

    /** Send a request that starts an operation, then follow it. Errors are thrown to the caller. */
    async function start(request: () => Promise<ShardOperationResult>): Promise<void> {
        requesting.value = true;
        try {
            operation.value = (await request()).operation;
        } finally {
            requesting.value = false;
        }

        void follow();
    }

    const restart = (shardId: number) => start(() => useApi().restartShard(shardId));
    const restartAll = () => start(() => useApi().restartAllShards());
    const stop = (shardId: number) => start(() => useApi().stopShard(shardId));

    return {
        items,
        gateway,
        queuePersistence,
        operation,
        loading,
        error,
        readyCount,
        busy,
        fetch,
        follow,
        restart,
        restartAll,
        stop,
    };
});
