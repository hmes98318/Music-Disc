import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { BotIntents, BotRuntime, BotSummary, BotTrackFailures } from '~/composables/useApi';

/**
 * Bot information store.
 * Caches the bot summary (static info) and runtime status (real-time metrics).
 * Pages use this store to share bot data without redundant API calls.
 */
export const useBotStore = defineStore('bot', () => {
    const summary = ref<BotSummary | null>(null);
    const runtime = ref<BotRuntime | null>(null);
    const intents = ref<BotIntents | null>(null);
    const trackFailures = ref<BotTrackFailures | null>(null);
    const summaryLoading = ref(false);
    const runtimeLoading = ref(false);
    const intentsLoading = ref(false);
    const summaryError = ref('');
    const runtimeError = ref('');
    const intentsError = ref('');
    const trackFailuresError = ref('');

    async function fetchSummary(): Promise<void> {
        summaryLoading.value = true;
        try {
            const api = useApi();
            summary.value = await api.getBotSummary();
            summaryError.value = '';
        } catch {
            summaryError.value = 'Failed to load bot summary.';
        } finally {
            summaryLoading.value = false;
        }
    }

    async function fetchRuntime(): Promise<void> {
        runtimeLoading.value = true;
        try {
            const api = useApi();
            runtime.value = await api.getBotRuntime();
            runtimeError.value = '';
        } catch {
            runtimeError.value = 'Failed to load runtime status.';
        } finally {
            runtimeLoading.value = false;
        }
    }

    async function fetchIntents(): Promise<void> {
        intentsLoading.value = true;
        intentsError.value = '';
        try {
            const api = useApi();
            intents.value = await api.getBotIntents();
        } catch {
            intentsError.value = 'Failed to load intent configuration.';
        } finally {
            intentsLoading.value = false;
        }
    }

    async function fetchTrackFailures(): Promise<void> {
        try {
            const api = useApi();
            trackFailures.value = await api.getBotTrackFailures();
            trackFailuresError.value = '';
        } catch {
            trackFailuresError.value = 'Failed to load the playback errors.';
        }
    }

    return {
        summary,
        runtime,
        intents,
        trackFailures,
        summaryLoading,
        runtimeLoading,
        intentsLoading,
        summaryError,
        runtimeError,
        intentsError,
        trackFailuresError,
        fetchSummary,
        fetchRuntime,
        fetchIntents,
        fetchTrackFailures,
    };
});
