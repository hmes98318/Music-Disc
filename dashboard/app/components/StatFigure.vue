<template>
    <div class="min-w-0">
        <p class="text-[13px] font-medium text-muted">{{ label }}</p>
        <p class="mt-1 text-2xl font-bold tabular-nums text-header wrap-anywhere">{{ value }}</p>
        <slot />
    </div>
</template>

<script setup lang="ts">
/** A large figure with its name, as part of a card. */
defineProps<{
    label: string;
    value: string | number;
}>();
</script>
