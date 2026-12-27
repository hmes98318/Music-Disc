<template>
    <AppPage :title="$t('shards.detail.title', { id: shardId })" back-to="/shards" :back-label="$t('shards.detail.back')">
        <template v-if="shard" #meta>
            <ShardStatusBadge :status="shard.status" :unresponsive="shard.unresponsive" />
        </template>
        <template v-if="shard" #actions>
            <LiveStatus :updated-at="updatedAt" :failed="stale" />
            <button type="button" class="btn btn-secondary" :disabled="shardsStore.busy" @click="restartOne(shard)">
                {{ running ? $t('shards.restart') : $t('shards.start') }}
            </button>
            <button
                v-if="canStopShard(shard)"
                type="button"
                class="btn btn-danger"
                :disabled="shardsStore.busy"
                @click="stopOne(shard)"
            >
                {{ $t('shards.stop') }}
            </button>
        </template>

        <div v-if="loading" class="flex justify-center py-12"><span class="spinner" /></div>

        <p v-else-if="!shard" class="py-12 text-center text-muted">
            {{ notFound ? $t('shards.detail.notFound', { id: shardId }) : $t('common.failedToLoad') }}
        </p>

        <div v-else class="flex flex-col gap-6">
            <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PageSection :title="$t('index.runtime')">
                    <KeyValueList :rows="runtimeRows" />
                </PageSection>

                <PageSection :title="$t('shards.detail.process')">
                    <template #actions>
                        <NuxtLink :to="{ path: '/servers', query: { shardId: shard.id } }" class="link">
                            {{ $t('shards.detail.viewServers') }}
                        </NuxtLink>
                        <NuxtLink :to="{ path: '/logs', query: { source: shard.id } }" class="link">
                            {{ $t('shards.detail.viewLogs') }}
                        </NuxtLink>
                    </template>
                    <KeyValueList :rows="processRows" />
                </PageSection>

                <PageSection class="lg:col-span-2" :title="$t('shards.detail.events')">
                    <p v-if="shard.events.length === 0" class="py-2 text-muted">{{ $t('shards.detail.noEvents') }}</p>
                    <div v-else class="max-h-96 overflow-y-auto">
                        <table class="data-table">
                            <tbody>
                                <tr v-for="(event, index) in [...shard.events].reverse()" :key="`${event.at}-${index}`">
                                    <td class="whitespace-nowrap text-muted">{{ formatShortDateTime(event.at) }}</td>
                                    <td class="w-full">
                                        <StatusDot :tone="eventTone(event.type)" :label="$t(`shards.event.${event.type}`)" />
                                        <p v-if="event.detail" class="text-sub wrap-anywhere">{{ event.detail }}</p>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </PageSection>
            </div>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ApiError } from '~/composables/useApi';

import type { ShardDetail, ShardEventType } from '~/composables/useApi';
import type { StatusTone } from '~/types/StatusDot.types';

const route = useRoute();
const shardsStore = useShardsStore();
const { t } = useI18n();
const { restartOne, stopOne } = useShardActions();

const shardId = computed(() => Number(route.params.id));
const shard = ref<ShardDetail | null>(null);
const loading = ref(true);
const notFound = ref(false);
const stale = ref(false);

const running = computed(() => (shard.value ? isShardRunning(shard.value) : false));

async function refresh(): Promise<void> {
    await shardsStore.fetch();

    try {
        shard.value = await useApi().getShard(shardId.value);
        notFound.value = false;
        stale.value = false;
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
            shard.value = null;
            notFound.value = true;
        }
        // Another kind of failure keeps what is shown; the next refresh tries again
        stale.value = true;
    } finally {
        loading.value = false;
    }
}

const { updatedAt } = useAutoRefresh(5_000, refresh);

// An operation started here changes the shard faster than the refresh: read it when the store learns about it
watch(
    () => shardsStore.items,
    () => {
        const info = shardsStore.items.find((item) => item.id === shardId.value);
        if (info && shard.value) shard.value = { ...info, events: shard.value.events };
    },
);

const runtimeRows = computed(() => {
    const info = shard.value;
    if (!info) return [];

    const current = running.value ? info.stats : null;

    return [
        { label: t('shards.table.servers'), value: info.stats?.guilds ?? '-' },
        { label: `${t('shards.table.players')} (${t('shards.detail.playersHint')})`, value: shardPlayersText(info) },
        { label: t('shards.table.ping'), value: shardPing(info) },
        { label: t('shards.table.memory'), value: current ? formatMegabytes(current.memory.rss) : '-' },
        { label: t('index.heap'), value: current ? formatMegabytes(current.memory.heapUsed) : '-' },
        { label: t('shards.table.cpu'), value: current ? `${current.cpuPercent.toFixed(1)}%` : '-' },
        { label: t('shards.table.loop'), value: current ? `${current.eventLoop.p99Ms.toFixed(1)} ms` : '-' },
        { label: t('shards.detail.loopMax'), value: current ? `${current.eventLoop.maxMs.toFixed(1)} ms` : '-' },
    ];
});

function ago(value: string | null | undefined): string {
    return value ? t('shards.detail.ago', { time: formatDuration(Date.now() - Date.parse(value)) }) : '-';
}

const processRows = computed(() => {
    const info = shard.value;
    if (!info) return [];

    const exit = info.lastExit;
    const exitText = exit
        ? `${t('shards.detail.exitCode', { code: exit.code ?? '-', signal: exit.signal ?? '-' })} (${t(exit.expected ? 'shards.detail.exitExpected' : 'shards.detail.exitUnexpected')}), ${ago(exit.at)}`
        : '-';

    return [
        { label: 'PID', value: info.pid ?? '-' },
        { label: t('shards.detail.startedAt'), value: formatISODateTime(info.startedAt) },
        { label: t('common.uptime'), value: running.value && info.startedAt ? formatDuration(Date.now() - Date.parse(info.startedAt)) : '-' },
        { label: t('shards.table.restarts'), value: info.restarts },
        { label: t('shards.detail.lastReport'), value: ago(info.lastHeartbeatAt) },
        { label: t('shards.detail.lastExit'), value: exitText },
    ];
});

function eventTone(type: ShardEventType): StatusTone {
    if (type === 'ready' || type === 'resume' || type === 'recovered') return 'online';
    if (type === 'crashed' || type === 'unresponsive' || type === 'operation-failed') return 'danger';
    if (type === 'exit' || type === 'stop' || type === 'spawn') return 'offline';
    return 'warning';
}
</script>
