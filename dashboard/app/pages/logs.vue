<template>
    <div class="flex h-full flex-col gap-4">
        <!-- Header -->
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <h1 class="font-display text-xl font-extrabold tracking-wide text-snow">{{ $t('logs.title') }}</h1>
            <div class="flex items-center gap-2">
                <span class="rounded-full bg-surface px-3 py-1 text-xs text-fog">
                    {{ $t('localnode.total', { count: logStream.totalItems.value }) }}
                </span>
                <span class="rounded-full bg-blurple/15 px-3 py-1 text-xs font-medium text-blurple-light">
                    {{ $t('index.refreshIn', { countdown }) }}
                </span>
            </div>
        </div>

        <!-- Filters -->
        <div class="flex shrink-0 flex-wrap items-center gap-2">
            <FilterSelect v-model="filters.level" :label="$t('logs.level')" :options="levelOptions" />
            <FilterSelect v-model="filters.source" :label="$t('logs.source')" :options="sourceOptions" />
            <FilterSelect v-model="filters.scope" :label="$t('logs.scope')" :options="scopeOptions" />
            <input
                v-model="searchInput"
                type="search"
                maxlength="200"
                class="min-w-48 flex-1 rounded-xl border border-line bg-input-bg px-4 py-2 text-sm text-snow outline-none placeholder:text-muted focus:border-blurple"
                :placeholder="$t('logs.searchLogs')"
                :aria-label="$t('logs.searchLogs')"
            />
            <IconButton icon="lucide:filter-x" :label="$t('logs.clear')" :disabled="!filtering" @click="clearFilters" />
        </div>

        <!-- Full-height log terminal panel -->
        <div class="min-h-0 flex-1 rounded-2xl bg-panel p-4 shadow">
            <LogConsole
                ref="logConsole"
                :entries="logStream.logs.value"
                :initial-loading="logStream.loading.value"
                :loading-older="logStream.loadingOlder.value"
                :stretch="true"
                :empty-text="filtering ? $t('logs.noMatches') : $t('localnode.emptyLogs')"
                @reach-top="loadOlderLogs"
            >
                <LogRecords :records="logStream.logs.value" />
            </LogConsole>
        </div>
    </div>
</template>

<script setup lang="ts">
import type { BotLogFacets, BotLogFilters, LogQuery } from '~/composables/useApi';

type LogConsoleInstance = {
    captureSnapshot: () => { scrollHeight: number; scrollTop: number };
    isNearBottom: () => boolean;
    restoreSnapshot: (s: { scrollHeight: number; scrollTop: number }) => void;
    scrollToBottom: () => void;
};

const SEARCH_DELAY = 300;

const { t } = useI18n();
const api = useApi();

/** Empty strings mean no filtering */
const filters = reactive({ level: '', source: '', scope: '', q: '' });
const searchInput = ref('');
const facets = ref<BotLogFacets>({ scopes: [], sources: [] });
const filtering = computed(() => Object.values(filters).some(Boolean));

const logStream = useLogStream(async (query: LogQuery) => {
    const used = Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) as BotLogFilters;
    const page = await api.getBotLogs({ ...query, ...used });
    facets.value = page.facets;
    return page;
});
const logConsole = ref<LogConsoleInstance | null>(null);
const { countdown } = useAutoRefresh(1_000, refreshLogs, { immediate: false });

const levelOptions = computed(() => [
    { value: '', label: t('logs.allLevels') },
    { value: 'error', label: 'ERROR' },
    { value: 'warn', label: t('logs.levelAndAbove', { level: 'WARN' }) },
    { value: 'info', label: t('logs.levelAndAbove', { level: 'INFO' }) },
]);

const sourceOptions = computed(() => [
    { value: '', label: t('logs.allSources') },
    ...facets.value.sources.map((source) => ({
        value: String(source),
        label: source === 'main' ? t('logs.mainProcess') : t('servers.shardId', { id: source }),
    })),
]);

const scopeOptions = computed(() => [
    { value: '', label: t('logs.allScopes') },
    ...facets.value.scopes.map((scope) => ({ value: scope, label: scope })),
]);

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(searchInput, (value) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        filters.q = value.trim();
    }, SEARCH_DELAY);
});

watch(filters, showLatest);

onMounted(showLatest);
onUnmounted(() => clearTimeout(searchTimer));

function showLatest() {
    logStream.fetchInitial(() => logConsole.value?.scrollToBottom());
}

function clearFilters() {
    searchInput.value = '';
    Object.assign(filters, { level: '', source: '', scope: '', q: '' });
}

async function refreshLogs() {
    await logStream.refreshLatest(
        () => logConsole.value?.isNearBottom() ?? true,
        () => logConsole.value?.scrollToBottom(),
        () => logConsole.value?.captureSnapshot() ?? { scrollHeight: 0, scrollTop: 0 },
        (s) => logConsole.value?.restoreSnapshot(s),
    );
}

async function loadOlderLogs() {
    await logStream.loadOlder(
        () => logConsole.value?.captureSnapshot() ?? { scrollHeight: 0, scrollTop: 0 },
        (s) => logConsole.value?.restoreSnapshot(s),
    );
}
</script>
