<template>
    <AppPage :title="$t('localnode.title')" flush>
        <template v-if="localNodeStore.summary?.enabled" #subtitle>
            <p class="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-sub">
                <StatusDot :tone="processState.tone" :label="processState.label" />
                <span v-for="item in processItems" :key="item.label">
                    {{ item.label }} <span class="font-semibold tabular-nums text-header">{{ item.value }}</span>
                </span>
            </p>
        </template>
        <template #actions>
            <LiveStatus :updated-at="updatedAt" :failed="Boolean(localNodeStore.error) || logStream.failed.value" />
            <template v-if="localNodeStore.summary?.enabled">
                <button type="button" class="btn btn-secondary" :disabled="controlDisabled" @click="handleRestart">
                    <ButtonLabel :loading="localNodeStore.controlLoading && currentAction === 'restart'">
                        {{ $t('localnode.restart') }}
                    </ButtonLabel>
                </button>
                <button type="button" class="btn btn-danger" :disabled="controlDisabled" @click="handleStop">
                    <ButtonLabel :loading="localNodeStore.controlLoading && currentAction === 'stop'">
                        {{ $t('localnode.stop') }}
                    </ButtonLabel>
                </button>
            </template>
        </template>

        <div v-if="pageLoading" class="flex justify-center py-12"><span class="spinner" /></div>

        <p v-else-if="!localNodeStore.summary" class="notice notice-danger mx-4 md:mx-8">{{ $t('common.failedToLoad') }}</p>

        <div v-else-if="!localNodeStore.summary.enabled" class="px-4 md:px-8">
            <div class="card max-w-3xl">
                <p class="font-medium text-header">{{ $t('localnode.disabledNotice') }}</p>
                <p class="mt-1 text-sm text-muted">{{ $t('localnode.enableHint') }}</p>
            </div>
        </div>

        <div v-else class="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 md:px-8 md:pb-8">
            <div class="flex shrink-0 items-center justify-between gap-3">
                <h2 class="text-sm font-semibold text-sub">{{ $t('localnode.logs') }}</h2>
                <span class="text-sm text-muted">{{ $t('common.total', { count: logStream.totalItems.value }) }}</span>
            </div>
            <div class="min-h-0 flex-1 overflow-hidden rounded-xl">
                <LogConsole
                    ref="logConsole"
                    :entries="logStream.logs.value"
                    :initial-loading="logStream.loading.value"
                    :loading-older="logStream.loadingOlder.value"
                    nowrap
                    :empty-text="$t('localnode.emptyLogs')"
                    @reach-top="loadOlderLogs"
                />
            </div>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import type { StatusTone } from '~/types/StatusDot.types';

type LogConsoleInstance = {
    captureSnapshot: () => { scrollHeight: number; scrollTop: number };
    isNearBottom: () => boolean;
    restoreSnapshot: (s: { scrollHeight: number; scrollTop: number }) => void;
    scrollToBottom: () => void;
};

const api = useApi();
const localNodeStore = useLocalNodeStore();
const logStream = useLogStream((q) => api.getLocalNodeLogs(q));
const logConsole = ref<LogConsoleInstance | null>(null);
const pageLoading = ref(true);
const currentAction = ref<'restart' | 'stop' | ''>('');
const { t } = useI18n();
const toast = useToast();

const controlDisabled = computed(() => localNodeStore.controlLoading || Boolean(localNodeStore.summary?.process.starting));

const processState = computed<{ tone: StatusTone; label: string }>(() => {
    const process = localNodeStore.summary?.process;
    if (process?.starting) return { tone: 'warning', label: t('localnode.starting') };
    if (process?.active) return { tone: 'online', label: t('localnode.running') };
    return { tone: 'danger', label: t('localnode.stopped') };
});

const processItems = computed(() => {
    const process = localNodeStore.summary?.process;
    if (!process) return [];

    return [
        { label: t('localnode.pid'), value: process.pid ?? '-' },
        { label: t('localnode.port'), value: process.port ?? '-' },
        { label: t('localnode.autoRestart'), value: process.autoRestart ? t('common.enabled') : t('common.disabled') },
    ];
});

const { updatedAt } = useAutoRefresh(3_000, localNodeStore.fetchSummary, { immediate: false });
useAutoRefresh(1_000, refreshLogs, { immediate: false });

onMounted(async () => {
    await localNodeStore.fetchSummary();
    pageLoading.value = false;
    if (localNodeStore.summary?.enabled) {
        await logStream.fetchInitial(() => logConsole.value?.scrollToBottom());
    }
});

async function refreshLogs() {
    if (!localNodeStore.summary?.enabled) return;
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

async function handleRestart() {
    currentAction.value = 'restart';
    if (await localNodeStore.restart()) toast.success(t('localnode.restarted'));
    else toast.danger(t('localnode.restartFailed'));
    currentAction.value = '';
}

async function handleStop() {
    currentAction.value = 'stop';
    if (await localNodeStore.stop()) toast.success(t('localnode.stopDone'));
    else toast.danger(t('localnode.stopFailed'));
    currentAction.value = '';
}
</script>
