import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { LocalNodeSummary } from '~/composables/useApi';

/**
 * Local Lavalink node store.
 * Manages the local node feature summary, process state, and control actions
 * (restart / stop) with their loading state. The caller tells how they went.
 */
export const useLocalNodeStore = defineStore('localNode', () => {
    const summary = ref<LocalNodeSummary | null>(null);
    const loading = ref(true);
    const error = ref('');
    const controlLoading = ref(false);

    async function fetchSummary(): Promise<void> {
        try {
            const api = useApi();
            summary.value = await api.getLocalNodeSummary();
            error.value = '';
        } catch {
            error.value = 'Unable to load local node status.';
        } finally {
            loading.value = false;
        }
    }

    /** Resolves to whether it worked */
    async function control(request: () => Promise<unknown>): Promise<boolean> {
        controlLoading.value = true;
        try {
            await request();
            return true;
        } catch {
            return false;
        } finally {
            controlLoading.value = false;
        }
    }

    const restart = () => control(() => useApi().ensureLocalNodeProcess(true));
    const stop = () => control(() => useApi().stopLocalNodeProcess());

    return {
        summary,
        loading,
        error,
        controlLoading,
        fetchSummary,
        restart,
        stop,
    };
});
