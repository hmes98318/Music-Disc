<template>
    <AppPage :title="$t('logs.title')" flush>
        <template #meta>
            <span class="text-xs text-muted">{{ $t('common.total', { count: logStream.totalItems.value }) }}</span>
        </template>
        <template #actions>
            <LiveStatus :updated-at="updatedAt" :failed="logStream.failed.value" />
        </template>

        <div class="flex shrink-0 flex-wrap items-center gap-3 px-4 pb-4 md:px-8">
            <FilterSelect v-model="filters.level" :label="$t('logs.level')" :options="levelOptions" />
            <FilterSelect v-model="filters.source" :label="$t('logs.source')" :options="sourceOptions" />
            <FilterSelect v-model="filters.scope" :label="$t('logs.scope')" :options="scopeOptions" />
            <input
                v-model="searchInput"
                type="search"
                maxlength="200"
                class="field min-w-40 flex-1"
                :placeholder="$t('logs.searchLogs')"
                :aria-label="$t('logs.searchLogs')"
            />
            <IconButton icon="lucide:filter-x" :label="$t('logs.clear')" :disabled="!filtering" @click="clearFilters" />
        </div>

        <div class="mx-4 mb-4 min-h-0 flex-1 overflow-hidden rounded-xl md:mx-8 md:mb-8">
            <LogConsole
                ref="logConsole"
                :entries="logStream.logs.value"
                :initial-loading="logStream.loading.value"
                :loading-older="logStream.loadingOlder.value"
                :empty-text="filtering ? $t('logs.noMatches') : $t('localnode.emptyLogs')"
                @reach-top="loadOlderLogs"
            >
                <LogRecords :records="logStream.logs.value" />
            </LogConsole>
        </div>
    </AppPage>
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
const route = useRoute();

/** Empty strings mean no filtering. A link from a shard page brings its source along. */
const linkedSource = typeof route.query.source === 'string' && /^\d+$/.test(route.query.source) ? route.query.source : '';
const filters = reactive({ level: '', source: linkedSource, scope: '', q: '' });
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
const { updatedAt } = useAutoRefresh(1_000, refreshLogs, { immediate: false });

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
