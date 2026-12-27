<template>
    <StatusDot :tone="tone" :label="$t(`shards.status.${label}`)" />
</template>

<script setup lang="ts">
import type { ShardStatus } from '~/composables/useApi';
import type { StatusTone } from '~/types/StatusDot.types';

const props = defineProps<{
    status: ShardStatus;
    /** The process runs but does not report */
    unresponsive?: boolean;
}>();

/** A running shard that does not report is shown as such, whatever its status says */
const label = computed(() => (props.unresponsive && props.status !== 'stopped' ? 'unresponsive' : props.status));

const tone = computed<StatusTone>(() => {
    switch (label.value) {
        case 'ready':
            return 'online';
        case 'starting':
        case 'reconnecting':
        case 'stopping':
            return 'warning';
        case 'crashed':
        case 'unresponsive':
            return 'danger';
        default:
            return 'offline';
    }
});
</script>
