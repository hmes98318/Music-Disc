import { useI18n } from 'vue-i18n';

import type { ShardOperation } from '~/composables/useApi';

const KEY = 'shard-operation';

// Kept across layouts: an operation is only reported once
let running = false;
let reportedFailure = '';

/** Says in one toast what the running shard operation is doing, and then how it ended */
export function useShardOperationToast(): void {
    const shardsStore = useShardsStore();
    const toast = useToast();
    const { t } = useI18n();

    function progress(operation: ShardOperation): string {
        const shard = operation.current ?? operation.shardIds.join(', ');
        if (operation.type === 'rolling-restart') {
            return t('shards.operation.rollingRestart', {
                shard,
                done: operation.completed,
                total: operation.shardIds.length,
            });
        }
        return t(operation.type === 'stop' ? 'shards.operation.stop' : 'shards.operation.restart', { shard });
    }

    watch(
        () => shardsStore.operation,
        (operation) => {
            if (operation?.state === 'running') {
                running = true;
                toast.show({ key: KEY, tone: 'info', busy: true, message: progress(operation) });
                // Whatever page is open next, the toast must learn how the operation ends
                void shardsStore.follow();
                return;
            }

            const failure = operation?.state === 'failed' ? JSON.stringify(operation) : '';

            if (failure && (running || failure !== reportedFailure)) {
                reportedFailure = failure;
                toast.show({ key: KEY, tone: 'danger', message: t('shards.operation.failed', { error: operation?.error ?? '' }) });
            } else if (running) {
                if (operation) toast.show({ key: KEY, tone: 'success', message: t('shards.operation.done') });
                else toast.dismiss(KEY);
            }

            running = false;
        },
        { immediate: true },
    );
}
