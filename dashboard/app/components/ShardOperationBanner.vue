<template>
    <p v-if="text" class="mb-4 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm" :class="toneClass">
        <span
            v-if="shardsStore.operation?.state === 'running'"
            class="inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-warning/30 border-t-warning"
        />
        {{ text }}
    </p>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

/** Says what the running shard operation is doing, or why the last one failed */
const shardsStore = useShardsStore();
const { t } = useI18n();

const text = computed(() => {
    const operation = shardsStore.operation;
    if (!operation) return '';

    if (operation.state === 'failed') {
        return t('shards.operation.failed', { error: operation.error ?? '' });
    }

    if (operation.state === 'running') {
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

    return '';
});

const toneClass = computed(() =>
    shardsStore.operation?.state === 'failed' ? 'bg-danger/15 text-danger' : 'bg-warning/10 text-warning',
);
</script>
