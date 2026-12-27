<template>
    <span class="flex items-center gap-1.5 whitespace-nowrap text-[13px]" :class="failed ? 'text-warning' : 'text-muted'">
        <span class="size-2 shrink-0 rounded-full" :class="failed ? 'bg-warning' : 'bg-online'" />
        <span>{{ failed ? $t('common.stale') : $t('common.live') }}</span>
        <span class="tabular-nums max-sm:hidden">{{ formatTime(shownAt) }}</span>
    </span>
</template>

<script setup lang="ts">
/** Says when the page last got its data, and that it is out of date when the refresh fails. */
const props = defineProps<{
    updatedAt: number;
    failed?: boolean;
}>();

/** The time of the last refresh that brought data */
const shownAt = ref(props.updatedAt);

watch(
    () => props.updatedAt,
    (time) => {
        if (!props.failed) shownAt.value = time;
    },
);
</script>
