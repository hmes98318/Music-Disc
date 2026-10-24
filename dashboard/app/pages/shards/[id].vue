<template>
    <div>
        <NuxtLink
            to="/shards"
            class="mb-4 inline-flex items-center gap-1.5 text-sm text-sub transition hover:text-snow"
        >
            <Icon name="lucide:arrow-left" class="size-4" />
            {{ $t('shards.detail.back') }}
        </NuxtLink>

        <!-- Loading -->
        <div v-if="loading" class="flex min-h-50 items-center justify-center">
            <span class="inline-block size-8 animate-spin rounded-full border-[3px] border-line border-t-blurple" />
        </div>

        <!-- Not found or failed -->
        <div
            v-else-if="!shard"
            class="flex flex-col items-center justify-center rounded-2xl bg-panel px-8 py-16 text-center"
        >
            <Icon :name="notFound ? 'lucide:layers' : 'lucide:circle-alert'" class="mb-4 size-12 text-muted" />
            <p class="text-sm text-muted">
                {{ notFound ? $t('shards.detail.notFound', { id: shardId }) : $t('common.failedToLoad') }}
            </p>
        </div>

        <template v-else>
            <!-- Header -->
            <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                    <h1 class="font-display text-xl font-extrabold tracking-wide text-snow">
                        {{ $t('shards.detail.title', { id: shard.id }) }}
                    </h1>
                    <ShardStatusBadge :status="shard.status" :unresponsive="shard.unresponsive" />
                </div>
                <div class="flex items-center gap-3">
                    <span class="rounded-full bg-blurple/15 px-3 py-1 text-xs font-medium text-blurple-light">
                        {{ $t('index.refreshIn', { countdown }) }}
                    </span>
                    <IconButton
                        :icon="running ? 'lucide:rotate-cw' : 'lucide:play'"
                        tone="primary"
                        :label="running ? $t('shards.restart') : $t('shards.start')"
                        :disabled="shardsStore.busy"
                        @click="restartOne(shard)"
                    />
                    <IconButton
                        v-if="canStopShard(shard)"
                        icon="lucide:square"
                        tone="danger"
                        :label="$t('shards.stop')"
                        :disabled="shardsStore.busy"
                        @click="stopOne(shard)"
                    />
                </div>
            </div>

            <ShardOperationBanner />
            <p v-if="actionError" class="mb-4 rounded-xl bg-danger/15 px-4 py-2.5 text-sm text-danger">
                {{ actionError }}
            </p>

            <!-- Stats -->
            <div class="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
                <div class="rounded-2xl bg-panel p-5 shadow">
                    <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.table.servers') }}</p>
                    <p class="mt-1 text-2xl font-bold text-snow">{{ shard.stats?.guilds ?? '-' }}</p>
                    <NuxtLink
                        :to="{ path: '/servers', query: { shardId: shard.id } }"
                        class="mt-2 inline-flex items-center gap-1 text-xs text-blurple-light transition hover:underline"
                    >
                        {{ $t('shards.detail.viewServers') }}
                        <Icon name="lucide:arrow-right" class="size-3" />
                    </NuxtLink>
                </div>
                <div class="rounded-2xl bg-panel p-5 shadow">
                    <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.table.players') }}</p>
                    <p class="mt-1 text-2xl font-bold text-snow">{{ playersText }}</p>
                    <p class="mt-2 text-xs text-muted">{{ $t('shards.detail.playersHint') }}</p>
                </div>
                <div class="rounded-2xl bg-panel p-5 shadow">
                    <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.table.ping') }}</p>
                    <p class="mt-1 text-2xl font-bold text-snow">{{ pingText }}</p>
                </div>
                <div class="rounded-2xl bg-panel p-5 shadow">
                    <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.table.memory') }}</p>
                    <p class="mt-1 text-2xl font-bold text-snow">
                        {{ running && shard.stats ? formatMegabytes(shard.stats.memory.rss) : '-' }}
                    </p>
                    <p class="mt-2 text-xs text-muted">
                        {{ $t('index.heap') }}:
                        {{ running && shard.stats ? formatMegabytes(shard.stats.memory.heapUsed) : '-' }}
                    </p>
                </div>
                <div class="rounded-2xl bg-panel p-5 shadow">
                    <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.table.cpu') }}</p>
                    <p class="mt-1 text-2xl font-bold text-snow">
                        {{ running && shard.stats ? `${shard.stats.cpuPercent.toFixed(1)}%` : '-' }}
                    </p>
                </div>
                <div class="rounded-2xl bg-panel p-5 shadow">
                    <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.table.loop') }}</p>
                    <p class="mt-1 text-2xl font-bold text-snow">
                        {{ running && shard.stats ? `${shard.stats.eventLoop.p99Ms.toFixed(1)} ms` : '-' }}
                    </p>
                    <p class="mt-2 text-xs text-muted">
                        {{ $t('shards.detail.loopMax') }}:
                        {{ running && shard.stats ? `${shard.stats.eventLoop.maxMs.toFixed(1)} ms` : '-' }}
                    </p>
                </div>
            </div>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <!-- Process -->
                <div class="rounded-2xl bg-panel p-6 shadow">
                    <h2 class="mb-4 text-[13px] font-semibold tracking-wide text-muted">{{ $t('shards.detail.process') }}</h2>
                    <ul class="space-y-2.5">
                        <li v-for="row in processRows" :key="row.label" class="flex justify-between gap-4 text-sm">
                            <span class="text-muted">{{ row.label }}</span>
                            <span class="text-right font-medium text-snow">{{ row.value }}</span>
                        </li>
                    </ul>
                </div>

                <!-- Events -->
                <div class="rounded-2xl bg-panel p-6 shadow">
                    <h2 class="mb-4 text-[13px] font-semibold tracking-wide text-muted">{{ $t('shards.detail.events') }}</h2>
                    <p v-if="shard.events.length === 0" class="text-sm text-muted">{{ $t('shards.detail.noEvents') }}</p>
                    <ul v-else class="max-h-96 space-y-3 overflow-y-auto pr-1">
                        <li v-for="(event, index) in [...shard.events].reverse()" :key="`${event.at}-${index}`" class="flex gap-3 text-sm">
                            <span class="mt-1.5 size-2 shrink-0 rounded-full" :class="eventDot(event.type)" />
                            <div class="min-w-0">
                                <p class="font-medium text-snow">{{ $t(`shards.event.${event.type}`) }}</p>
                                <p class="text-xs text-muted">{{ formatISODateTime(event.at) }}</p>
                                <p v-if="event.detail" class="break-words text-xs text-sub">{{ event.detail }}</p>
                            </div>
                        </li>
                    </ul>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ApiError } from '~/composables/useApi';
import type { ShardDetail, ShardEventType } from '~/composables/useApi';

const route = useRoute();
const shardsStore = useShardsStore();
const { t } = useI18n();
const { actionError, restartOne, stopOne } = useShardActions();

const shardId = computed(() => Number(route.params.id));
const shard = ref<ShardDetail | null>(null);
const loading = ref(true);
const notFound = ref(false);

const running = computed(() => (shard.value ? isShardRunning(shard.value) : false));

async function refresh(): Promise<void> {
    await shardsStore.fetch();

    try {
        shard.value = await useApi().getShard(shardId.value);
        notFound.value = false;
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
            shard.value = null;
            notFound.value = true;
        }
        // Another kind of failure keeps what is shown; the next refresh tries again
    } finally {
        loading.value = false;
    }
}

const { countdown } = useAutoRefresh(5_000, refresh);

// An operation started here changes the shard faster than the refresh: read it when the store learns about it
watch(
    () => shardsStore.items,
    () => {
        const info = shardsStore.items.find((item) => item.id === shardId.value);
        if (info && shard.value) shard.value = { ...info, events: shard.value.events };
    },
);

const playersText = computed(() => {
    const stats = shard.value?.stats;
    return running.value && stats ? `${stats.players.playing} / ${stats.players.total}` : '-';
});

const pingText = computed(() => {
    const ping = running.value ? (shard.value?.stats?.ping ?? -1) : -1;
    return ping >= 0 ? `${ping} ms` : '-';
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

function eventDot(type: ShardEventType): string {
    if (type === 'ready' || type === 'resume' || type === 'recovered') return 'bg-online';
    if (type === 'crashed' || type === 'unresponsive' || type === 'operation-failed') return 'bg-danger';
    if (type === 'exit' || type === 'stop') return 'bg-muted';
    return 'bg-warning';
}
</script>
