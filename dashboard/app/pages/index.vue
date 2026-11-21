<template>
    <div class="max-w-300">
        <!-- Header -->
        <div class="mb-6 flex items-center justify-between">
            <h1 class="font-display text-xl font-extrabold tracking-wide text-snow">{{ $t('common.dashboard') }}</h1>
            <span class="rounded-full bg-blurple/15 px-3 py-1 text-xs font-medium text-blurple-light">
                {{ $t('index.refreshIn', { countdown }) }}
            </span>
        </div>

        <!-- System Info + Guild Overview -->
        <div class="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <!-- System Info -->
            <div class="rounded-2xl bg-panel p-8 shadow">
                <h2 class="mb-4 text-[13px] font-semibold tracking-wide text-muted">{{ $t('index.systemInfo') }}</h2>
                <div v-if="botStore.summaryLoading" class="flex min-h-30 items-center justify-center">
                    <span
                        class="inline-block size-7 animate-spin rounded-full border-[3px] border-line border-t-blurple"
                    />
                </div>
                <ul v-else-if="botStore.summary" class="flex flex-col gap-2.5">
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">Music Disc</span>
                        <span class="font-medium text-snow">{{ botStore.summary.versions.bot }}</span>
                    </li>
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">Node.js</span>
                        <span class="font-medium text-snow">{{ botStore.summary.versions.node }}</span>
                    </li>
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">Discord.js</span>
                        <span class="font-medium text-snow">{{ botStore.summary.versions.discordJs }}</span>
                    </li>
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">LavaShark</span>
                        <span class="font-medium text-snow">{{ botStore.summary.versions.lavashark }}</span>
                    </li>
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">OS</span>
                        <span class="font-medium text-snow">{{ botStore.summary.environment.os }}</span>
                    </li>
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">CPU</span>
                        <span class="font-medium text-snow">{{ botStore.summary.environment.cpu }}</span>
                    </li>
                    <li class="flex justify-between text-sm">
                        <span class="text-muted">Startup Time</span>
                        <span class="font-medium text-snow">{{ startupTimeStr }}</span>
                    </li>
                </ul>
                <p v-else class="text-sm text-danger">{{ botStore.summaryError || $t('common.failedToLoad') }}</p>
            </div>

            <!-- Guild Overview -->
            <div class="flex flex-col rounded-2xl bg-panel p-8 shadow">
                <div class="mb-4 flex items-center justify-between gap-3">
                    <h2 class="text-[13px] font-semibold tracking-wide text-muted">{{ $t('index.guildOverview') }}</h2>
                    <NuxtLink to="/shards" class="text-xs text-blurple-light transition hover:underline">
                        {{ $t('index.manageShards') }}
                    </NuxtLink>
                </div>
                <div v-if="botStore.summaryLoading" class="flex min-h-30 items-center justify-center">
                    <span
                        class="inline-block size-7 animate-spin rounded-full border-[3px] border-line border-t-blurple"
                    />
                </div>
                <template v-else-if="botStore.summary">
                    <div class="mb-4 grid grid-cols-2 gap-4">
                        <div>
                            <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.totalGuilds') }}</p>
                            <p class="text-2xl font-bold text-snow">{{ botStore.summary.guilds.total }}</p>
                        </div>
                        <div>
                            <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('shards.summary.ready') }}</p>
                            <p class="text-2xl font-bold text-snow">
                                {{ shardsStore.readyCount }} / {{ shardsStore.items.length }}
                            </p>
                        </div>
                    </div>
                    <!-- One row per shard; many shards scroll inside the height the card next to it gives -->
                    <ul class="max-h-64 space-y-2 overflow-y-auto lg:max-h-none lg:min-h-24 lg:flex-1 lg:basis-0">
                        <li v-for="shard in shardsStore.items" :key="shard.id">
                            <NuxtLink
                                :to="`/shards/${shard.id}`"
                                class="flex items-center gap-3 rounded-xl bg-surface px-3 py-2 text-xs transition hover:bg-hover"
                            >
                                <span class="whitespace-nowrap font-semibold text-snow">
                                    {{ $t('servers.shardId', { id: shard.id }) }}
                                </span>
                                <span class="min-w-0 flex-1 truncate text-muted">
                                    {{ $t('index.shardServers', { count: shard.stats?.guilds ?? '-' }) }}
                                </span>
                                <span class="whitespace-nowrap tabular-nums text-muted">{{ shardPing(shard) }}</span>
                                <ShardStatusBadge :status="shard.status" :unresponsive="shard.unresponsive" />
                            </NuxtLink>
                        </li>
                    </ul>
                </template>
            </div>
        </div>

        <!-- Runtime -->
        <div class="rounded-2xl bg-panel p-8 shadow">
            <h2 class="mb-4 text-[13px] font-semibold tracking-wide text-muted">{{ $t('index.runtime') }}</h2>
            <div v-if="botStore.runtimeLoading && !botStore.runtime" class="flex min-h-25 items-center justify-center">
                <span class="inline-block size-7 animate-spin rounded-full border-[3px] border-line border-t-blurple" />
            </div>
            <template v-else-if="botStore.runtime">
                <div class="mb-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('common.uptime') }}</p>
                        <p class="mt-1 text-lg font-bold text-snow">{{ botStore.runtime.uptime }}</p>
                    </div>
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.cpuLoad') }}</p>
                        <ProgressBar :value="botStore.runtime.load.percent" :label="botStore.runtime.load.detail" />
                    </div>
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('common.ram') }}</p>
                        <ProgressBar :value="botStore.runtime.memory.percent" :label="botStore.runtime.memory.detail" />
                    </div>
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.heap') }}</p>
                        <ProgressBar :value="botStore.runtime.heap.percent" :label="botStore.runtime.heap.detail" />
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-4 border-t border-line pt-4">
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.gatewayPing') }}</p>
                        <p class="mt-0.5 text-sm font-medium text-snow">{{ pingStr }}</p>
                    </div>
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.activePlayers') }}</p>
                        <p class="mt-0.5 text-sm font-medium text-snow">
                            {{ botStore.runtime.players.total }} ({{ botStore.runtime.players.perShard.map((count) => count ?? '-').join(', ') }})
                        </p>
                    </div>
                </div>
            </template>
            <p v-else class="text-sm text-danger">{{ botStore.runtimeError || $t('common.failedToLoad') }}</p>
        </div>

        <!-- Playback errors -->
        <div class="mt-6 rounded-2xl bg-panel p-8 shadow">
            <h2 class="mb-4 text-[13px] font-semibold tracking-wide text-muted">{{ $t('index.playback.title') }}</h2>
            <template v-if="botStore.trackFailures">
                <div class="mb-4 grid grid-cols-2 gap-4">
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.playback.failed') }}</p>
                        <p class="text-2xl font-bold text-snow">{{ botStore.trackFailures.total }}</p>
                    </div>
                    <div>
                        <p class="text-[11px] font-semibold tracking-wide text-muted">{{ $t('index.playback.stopped') }}</p>
                        <p class="text-2xl font-bold text-snow">{{ botStore.trackFailures.aborted }}</p>
                    </div>
                </div>
                <p v-if="!botStore.trackFailures.items.length" class="text-sm text-muted">{{ $t('index.playback.empty') }}</p>
                <ul v-else class="max-h-80 space-y-2 overflow-y-auto">
                    <li
                        v-for="(failure, index) in botStore.trackFailures.items"
                        :key="`${failure.at}-${index}`"
                        class="rounded-xl bg-surface px-3 py-2 text-xs"
                    >
                        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <a
                                v-if="/^https?:/.test(failure.uri)"
                                :href="failure.uri"
                                target="_blank"
                                rel="noopener noreferrer"
                                class="w-full min-w-0 truncate font-semibold text-snow hover:underline sm:w-auto sm:flex-1"
                            >
                                {{ failure.title }}
                            </a>
                            <span v-else class="w-full min-w-0 truncate font-semibold text-snow sm:w-auto sm:flex-1">
                                {{ failure.title }}
                            </span>
                            <span v-if="failure.aborted" class="rounded-full bg-danger/15 px-2 py-0.5 text-[11px] font-semibold text-danger">
                                {{ $t('index.playback.stoppedBadge') }}
                            </span>
                            <span class="whitespace-nowrap tabular-nums text-muted">{{ formatISODateTime(failure.at) }}</span>
                        </div>
                        <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                            <NuxtLink :to="`/servers/${failure.guildId}`" class="text-blurple-light hover:underline">
                                {{ failure.guildName }}
                            </NuxtLink>
                            <span>{{ $t('servers.shardId', { id: failure.shardId }) }}</span>
                            <span>{{ failure.source }}</span>
                            <span class="w-full min-w-0 truncate sm:w-auto sm:flex-1" :title="failure.message">
                                {{ $t(`index.playback.kinds.${failure.kind}`) }}: {{ failure.message }}
                            </span>
                        </div>
                    </li>
                </ul>
            </template>
            <p v-else-if="botStore.trackFailuresError" class="text-sm text-danger">{{ $t('common.failedToLoad') }}</p>
            <div v-else class="flex min-h-20 items-center justify-center">
                <span class="inline-block size-7 animate-spin rounded-full border-[3px] border-line border-t-blurple" />
            </div>
        </div>

        <!-- Gateway Intents -->
        <div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <!-- Standard (non-privileged) Intents -->
            <div class="rounded-2xl bg-panel p-8 shadow">
                <h2 class="mb-1 text-[13px] font-semibold tracking-wide text-muted">{{ $t('index.gatewayIntents') }}</h2>
                <p class="mb-4 text-xs text-fog">{{ $t('index.nonPrivilegedDesc') }}</p>

                <div v-if="botStore.intentsLoading" class="flex min-h-20 items-center justify-center">
                    <span
                        class="inline-block size-7 animate-spin rounded-full border-[3px] border-line border-t-blurple"
                    />
                </div>
                <ul v-else-if="botStore.intents" class="flex flex-col divide-y divide-line">
                    <li
                        v-for="intent in standardIntents"
                        :key="intent.name"
                        class="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                        <span class="text-sm font-medium text-snow">{{ intent.name }}</span>
                        <div class="flex items-center gap-1.5">
                            <span
                                v-if="intent.required"
                                class="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-sub"
                            >
                                {{ $t('common.required') }}
                            </span>
                            <span
                                class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                :class="intentStatusClass(intent, false)"
                            >
                                {{ intentStatusLabel(intent, false) }}
                            </span>
                        </div>
                    </li>
                </ul>
                <p v-else class="text-sm text-danger">{{ botStore.intentsError || $t('common.failedToLoad') }}</p>
            </div>

            <!-- Privileged Intents -->
            <div class="rounded-2xl bg-panel p-8 shadow">
                <h2 class="mb-1 text-[13px] font-semibold tracking-wide text-muted">{{ $t('index.privilegedIntents') }}</h2>
                <p class="mb-4 text-xs text-fog">{{ $t('index.privilegedDesc') }}</p>

                <!-- Warning banner -->
                <div
                    v-if="botStore.intents?.hasExtraPrivileged"
                    class="mb-4 flex items-start gap-3 rounded-xl bg-warning/10 px-4 py-3"
                >
                    <Icon name="lucide:triangle-alert" class="mt-px size-4 shrink-0 text-warning" />
                    <p class="text-xs text-warning">
                        {{ $t('index.warningBanner') }}
                    </p>
                </div>

                <div v-if="botStore.intentsLoading" class="flex min-h-20 items-center justify-center">
                    <span
                        class="inline-block size-7 animate-spin rounded-full border-[3px] border-line border-t-blurple"
                    />
                </div>
                <ul v-else-if="botStore.intents" class="flex flex-col divide-y divide-line">
                    <li
                        v-for="intent in privilegedIntentsList"
                        :key="intent.name"
                        class="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                        <span class="text-sm font-medium text-snow">{{ intent.name }}</span>
                        <div class="flex items-center gap-1.5">
                            <span
                                v-if="intent.required"
                                class="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-sub"
                            >
                                {{ $t('common.required') }}
                            </span>
                            <span
                                class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                :class="intentStatusClass(intent, true)"
                            >
                                {{ intentStatusLabel(intent, true) }}
                            </span>
                        </div>
                    </li>
                </ul>
                <p v-else class="text-sm text-danger">{{ botStore.intentsError || $t('common.failedToLoad') }}</p>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { IntentStatus, ShardInfo } from '~/composables/useApi';

const botStore = useBotStore();
const { t } = useI18n();
const shardsStore = useShardsStore();
const { countdown } = useAutoRefresh(
    3_000,
    async () => {
        await Promise.all([botStore.fetchRuntime(), botStore.fetchTrackFailures(), shardsStore.fetch()]);
    },
    { immediate: false },
);

const startupTimeStr = computed(() => formatISODateTime(botStore.summary?.startupTime));

/** The gateway ping of a ready shard; in any other state the badge says what matters */
function shardPing(shard: ShardInfo): string {
    const ping = shard.status === 'ready' && !shard.unresponsive ? (shard.stats?.ping ?? -1) : -1;
    return ping >= 0 ? `${ping} ms` : '';
}

const pingStr = computed(() => {
    if (!botStore.runtime) return '-';
    return '[' + botStore.runtime.ping.gateway.map((ping) => (ping >= 0 ? ping : '-')).join(', ') + '] ms';
});

// Split intents into standard (non-privileged) and privileged for separate display
const standardIntents = computed(() => botStore.intents?.standard ?? []);
const privilegedIntentsList = computed(() => botStore.intents?.privileged ?? []);

function intentStatusClass(intent: IntentStatus, isPrivileged = false): string {
    if (!intent.enabled && intent.required) return 'bg-danger/15 text-danger';
    if (intent.enabled && !intent.required && isPrivileged) return 'bg-warning/15 text-warning';
    if (intent.enabled) return 'bg-online/15 text-online';
    return 'bg-surface text-sub';
}

function intentStatusLabel(intent: IntentStatus, isPrivileged = false): string {
    if (!intent.enabled && intent.required) return t('common.missing');
    if (intent.enabled && !intent.required && isPrivileged) return t('common.extra');
    if (intent.enabled) return t('common.enabled');
    if (isPrivileged) return t('common.notRequired');
    return t('common.inactive');
}

onMounted(async () => {
    await Promise.allSettled([
        botStore.fetchSummary(),
        botStore.fetchRuntime(),
        botStore.fetchIntents(),
        botStore.fetchTrackFailures(),
        shardsStore.fetch(),
    ]);
});
</script>
