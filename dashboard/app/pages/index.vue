<template>
    <AppPage :title="$t('common.dashboard')">
        <template #actions>
            <LiveStatus :updated-at="updatedAt" :failed="failed" />
        </template>

        <div class="flex flex-col gap-6">
            <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PageSection :title="$t('index.systemInfo')">
                    <template #meta>
                        <!-- Out of the way until it is wanted; a touch screen has no hover to show it -->
                        <CopyButton
                            v-if="systemReport"
                            class="-my-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/title:opacity-100 pointer-coarse:opacity-100"
                            :text="systemReport"
                            :label="$t('index.copySystemInfo')"
                        />
                    </template>
                    <KeyValueList v-if="botStore.summary" :rows="systemRows" />
                    <p v-else-if="botStore.summaryError" class="text-sm text-danger-text">{{ $t('common.failedToLoad') }}</p>
                    <div v-else class="flex justify-center py-8"><span class="spinner" /></div>
                </PageSection>

                <PageSection class="flex flex-col" :title="$t('index.guildOverview')">
                    <template #actions>
                        <NuxtLink to="/shards" class="link">{{ $t('index.manageShards') }}</NuxtLink>
                    </template>
                    <div class="mb-4 grid grid-cols-2 gap-4">
                        <StatFigure :label="$t('index.totalGuilds')" :value="botStore.summary?.guilds.total ?? '-'" />
                        <StatFigure :label="$t('shards.summary.ready')" :value="readyShards" />
                    </div>
                    <!-- One row per shard; many shards scroll inside the height the card next to it gives -->
                    <ul class="max-h-64 overflow-y-auto border-t border-line lg:max-h-none lg:min-h-28 lg:flex-1 lg:basis-0">
                        <li v-for="shard in shardsStore.items" :key="shard.id" class="border-b border-line">
                            <NuxtLink :to="`/shards/${shard.id}`" class="flex items-center gap-3 rounded-lg px-2 py-3 text-sm hover:bg-hover">
                                <span class="whitespace-nowrap font-semibold text-header">{{ $t('servers.shardId', { id: shard.id }) }}</span>
                                <span class="min-w-0 flex-1 truncate text-sub">
                                    {{ $t('index.shardServers', { count: shard.stats?.guilds ?? '-' }) }}
                                </span>
                                <span class="whitespace-nowrap tabular-nums text-sub">{{ shardPing(shard) }}</span>
                                <ShardStatusBadge :status="shard.status" :unresponsive="shard.unresponsive" />
                            </NuxtLink>
                        </li>
                    </ul>
                </PageSection>
            </div>

            <PageSection :title="$t('index.runtime')">
                <template v-if="botStore.runtime">
                    <div class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                        <StatFigure :label="$t('common.uptime')" :value="botStore.runtime.uptime" />
                        <StatFigure v-for="usage in usages" :key="usage.label" :label="usage.label" :value="`${usage.percent}%`">
                            <ProgressBar class="mt-2" :value="usage.percent" :neutral="usage.neutral" />
                            <p class="mt-1 text-[13px] tabular-nums text-muted">{{ usage.detail }}</p>
                        </StatFigure>
                    </div>
                    <div class="mt-6 grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2">
                        <div>
                            <p class="text-[13px] font-medium text-muted">{{ $t('index.gatewayPing') }}</p>
                            <p class="mt-1 text-base font-semibold tabular-nums text-header">{{ gatewayPing }}</p>
                        </div>
                        <div>
                            <p class="text-[13px] font-medium text-muted">{{ $t('index.activePlayers') }}</p>
                            <p class="mt-1 text-base font-semibold tabular-nums text-header">{{ activePlayers }}</p>
                        </div>
                    </div>
                </template>
                <p v-else-if="botStore.runtimeError" class="text-sm text-danger-text">{{ $t('common.failedToLoad') }}</p>
                <div v-else class="flex justify-center py-8"><span class="spinner" /></div>
            </PageSection>

            <PageSection :title="$t('index.playback.title')">
                <template v-if="botStore.trackFailures">
                    <div class="mb-4 grid grid-cols-2 gap-4">
                        <StatFigure :label="$t('index.playback.failed')" :value="botStore.trackFailures.total" />
                        <StatFigure :label="$t('index.playback.stopped')" :value="botStore.trackFailures.aborted" />
                    </div>
                    <p v-if="botStore.trackFailures.items.length === 0" class="text-sm text-muted">{{ $t('index.playback.empty') }}</p>
                    <ul v-else class="max-h-96 overflow-y-auto border-t border-line">
                        <li
                            v-for="(failure, index) in botStore.trackFailures.items"
                            :key="`${failure.at}-${index}`"
                            class="border-b border-line py-3 text-sm"
                        >
                            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <a
                                    v-if="/^https?:/.test(failure.uri)"
                                    :href="failure.uri"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="link w-full min-w-0 truncate font-semibold sm:w-auto sm:flex-1"
                                >
                                    {{ failure.title }}
                                </a>
                                <span v-else class="w-full min-w-0 truncate font-semibold text-header sm:w-auto sm:flex-1">
                                    {{ failure.title }}
                                </span>
                                <span v-if="failure.aborted" class="rounded-sm bg-danger-fill px-1.5 text-xs font-semibold text-white">
                                    {{ $t('index.playback.stoppedBadge') }}
                                </span>
                                <span class="whitespace-nowrap tabular-nums text-muted">{{ formatISODateTime(failure.at) }}</span>
                            </div>
                            <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                                <NuxtLink :to="`/servers/${failure.guildId}`" class="link">{{ failure.guildName }}</NuxtLink>
                                <span>{{ $t('servers.shardId', { id: failure.shardId }) }}</span>
                                <span>{{ failure.source }}</span>
                                <span class="w-full min-w-0 truncate sm:w-auto sm:flex-1" :title="failure.message">
                                    {{ $t(`index.playback.kinds.${failure.kind}`) }}: {{ failure.message }}
                                </span>
                            </div>
                        </li>
                    </ul>
                </template>
                <p v-else-if="botStore.trackFailuresError" class="text-sm text-danger-text">{{ $t('common.failedToLoad') }}</p>
                <div v-else class="flex justify-center py-8"><span class="spinner" /></div>
            </PageSection>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PageSection
                    v-for="group in intentGroups"
                    :key="group.title"
                    :title="group.title"
                    :description="group.description"
                    :title-href="group.href"
                >
                    <p v-if="group.warning" class="notice notice-warning mb-4 text-text">
                        <Icon name="lucide:triangle-alert" class="size-4 shrink-0 text-warning" />
                        {{ group.warning }}
                    </p>
                    <ul v-if="botStore.intents">
                        <li
                            v-for="intent in group.items"
                            :key="intent.name"
                            class="flex items-center justify-between gap-3 border-b border-line py-3 text-sm"
                        >
                            <ExternalLink :href="intentDocsUrl(intent.name)" class="font-medium text-header">
                                {{ intent.name }}
                            </ExternalLink>
                            <span class="flex shrink-0 items-center gap-4">
                                <span v-if="intent.required" class="text-muted">{{ $t('common.required') }}</span>
                                <StatusDot :tone="intent.tone" :label="intent.label" />
                            </span>
                        </li>
                    </ul>
                    <p v-else-if="botStore.intentsError" class="text-sm text-danger-text">{{ $t('common.failedToLoad') }}</p>
                    <div v-else class="flex justify-center py-8"><span class="spinner" /></div>
                </PageSection>
            </div>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import type { IntentStatus } from '~/composables/useApi';
import type { StatusTone } from '~/types/StatusDot.types';

const botStore = useBotStore();
const shardsStore = useShardsStore();
const { t, loadLocaleMessages } = useI18n();

/** GitHub issues are written in English, so is what gets pasted into one */
const REPORT_LOCALE = 'en-US';

async function refresh(): Promise<void> {
    await Promise.all([
        botStore.fetchSummary(),
        botStore.fetchRuntime(),
        botStore.fetchTrackFailures(),
        shardsStore.fetch(),
    ]);
}

const { updatedAt } = useAutoRefresh(3_000, refresh);
onMounted(() => botStore.fetchIntents());

const failed = computed(() => Boolean(botStore.runtimeError || botStore.trackFailuresError || shardsStore.error));

const readyShards = computed(() => (shardsStore.items.length ? `${shardsStore.readyCount} / ${shardsStore.items.length}` : '-'));

function systemRowsIn(translate: (key: string) => string) {
    const summary = botStore.summary;
    if (!summary) return [];

    return [
        { label: 'Music Disc', value: summary.versions.bot },
        { label: 'Node.js', value: summary.versions.node },
        { label: 'discord.js', value: summary.versions.discordJs },
        { label: 'LavaShark', value: summary.versions.lavashark },
        { label: translate('index.os'), value: summary.environment.os },
        { label: translate('index.cpu'), value: summary.environment.cpu },
        { label: translate('index.startedAt'), value: formatISODateTime(summary.startupTime) },
    ];
}

const systemRows = computed(() => systemRowsIn(t));

// Loaded ahead of the click: Safari only lets a page write to the clipboard straight from one
const reportReady = ref(false);
onMounted(async () => {
    await loadLocaleMessages(REPORT_LOCALE);
    reportReady.value = true;
});

/** The system information as Markdown, ready to paste into an issue */
const systemReport = computed(() => {
    if (!reportReady.value || !botStore.summary) return '';

    const english = (key: string) => t(key, {}, { locale: REPORT_LOCALE });
    const lines = systemRowsIn(english).map((row) => `- ${row.label}: ${row.value}`);
    return [`**${english('index.systemInfo')}:**`, ...lines].join('\n');
});

const usages = computed(() => {
    const runtime = botStore.runtime;
    if (!runtime) return [];

    return [
        { label: t('index.cpuLoad'), ...runtime.load, neutral: false },
        { label: t('common.ram'), ...runtime.memory, neutral: false },
        // V8 grows its heap as it needs to, so a nearly full heap is no warning
        { label: t('index.heap'), ...runtime.heap, neutral: true },
    ];
});

/** One value per shard; a shard that is not ready has none */
const gatewayPing = computed(() => {
    const pings = botStore.runtime?.ping.gateway ?? [];
    return pings.length > 0 ? `${pings.map((ping) => (ping >= 0 ? ping : '-')).join(', ')} ms` : '-';
});

const activePlayers = computed(() => {
    const players = botStore.runtime?.players;
    if (!players) return '-';
    if (players.perShard.length < 2) return String(players.total);

    return `${players.total} (${players.perShard.map((count) => count ?? '-').join(', ')})`;
});

function describeIntent(intent: IntentStatus, privileged: boolean): { tone: StatusTone; label: string } {
    if (!intent.enabled && intent.required) return { tone: 'danger', label: t('common.missing') };
    if (intent.enabled && !intent.required && privileged) return { tone: 'warning', label: t('common.extra') };
    if (intent.enabled) return { tone: 'online', label: t('common.enabled') };
    return { tone: 'offline', label: privileged ? t('common.notRequired') : t('common.inactive') };
}

const intentGroups = computed(() => {
    const intents = botStore.intents;

    return [
        {
            title: t('index.gatewayIntents'),
            href: GATEWAY_INTENTS_DOCS,
            description: t('index.nonPrivilegedDesc'),
            warning: '',
            items: (intents?.standard ?? []).map((intent) => ({ ...intent, ...describeIntent(intent, false) })),
        },
        {
            title: t('index.privilegedIntents'),
            href: PRIVILEGED_INTENTS_DOCS,
            description: t('index.privilegedDesc'),
            warning: intents?.hasExtraPrivileged ? t('index.warningBanner') : '',
            items: (intents?.privileged ?? []).map((intent) => ({ ...intent, ...describeIntent(intent, true) })),
        },
    ];
});
</script>
