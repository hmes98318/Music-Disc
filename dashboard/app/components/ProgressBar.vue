<template>
    <div class="h-2 overflow-hidden rounded-full bg-deep">
        <div
            class="h-full rounded-full transition-[width] duration-300"
            :class="colorClass"
            :style="{ width: `${Math.min(value, 100)}%` }"
        />
    </div>
</template>

<script setup lang="ts">
const props = defineProps<{
    /** 0–100 */
    value: number;
    /** For a figure that is normally near its limit: a full bar is no warning */
    neutral?: boolean;
}>();

const colorClass = computed(() => {
    if (props.neutral) return 'bg-offline';
    if (props.value >= 90) return 'bg-danger';
    return props.value >= 70 ? 'bg-warning' : 'bg-online';
});
</script>
