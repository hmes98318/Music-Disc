<template>
    <span class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="badgeClass">
        <span class="size-1.5 shrink-0 rounded-full" :class="dotClass" />
        {{ $t(`shards.status.${label}`) }}
    </span>
</template>

<script setup lang="ts">
import type { ShardStatus } from '~/composables/useApi';

const props = defineProps<{
    status: ShardStatus;
    /** The process runs but does not report */
    unresponsive?: boolean;
}>();

/** A running shard that does not report is shown as such, whatever its status says */
const label = computed(() => (props.unresponsive && props.status !== 'stopped' ? 'unresponsive' : props.status));

const tone = computed<'online' | 'warning' | 'danger' | 'muted'>(() => {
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
            return 'muted';
    }
});

const badgeClass = computed(
    () =>
        ({
            online: 'bg-online/15 text-online',
            warning: 'bg-warning/15 text-warning',
            danger: 'bg-danger/15 text-danger',
            muted: 'bg-line/50 text-muted',
        })[tone.value],
);

const dotClass = computed(
    () =>
        ({
            online: 'bg-online',
            warning: 'bg-warning',
            danger: 'bg-danger',
            muted: 'bg-muted',
        })[tone.value],
);
</script>
