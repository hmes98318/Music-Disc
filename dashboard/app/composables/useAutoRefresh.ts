import { onMounted, onUnmounted, ref, type Ref } from 'vue';

/**
 * Calls `callback` on mount (unless `immediate` is false) and then every `intervalMs` milliseconds.
 * `updatedAt` is the time the last call ended; whether it brought data is up to the caller.
 *
 * Usage:
 * ```ts
 * const { updatedAt } = useAutoRefresh(10_000, fetchRuntime);
 * // In template: <LiveStatus :updated-at="updatedAt" :failed="Boolean(error)" />
 * ```
 */
export function useAutoRefresh(
    intervalMs: number,
    callback: () => Promise<void> | void,
    options: { immediate?: boolean } = { immediate: true },
): { updatedAt: Ref<number> } {
    const updatedAt = ref(Date.now());

    let timer: ReturnType<typeof setInterval> | null = null;

    async function refresh(): Promise<void> {
        await callback();
        updatedAt.value = Date.now();
    }

    onMounted(async () => {
        if (options.immediate !== false) {
            await refresh();
        }
        timer = setInterval(refresh, intervalMs);
    });

    onUnmounted(() => {
        if (timer !== null) clearInterval(timer);
    });

    return { updatedAt };
}
