<template>
    <span class="inline-flex items-center gap-1 font-mono text-sm text-sub">
        {{ id }}
        <CopyButton :text="id" :label="$t('common.copy')" />
    </span>
</template>

<script setup lang="ts">
/** A Discord ID in full, with a button that copies it. */
defineProps<{
    id: string;
}>();
</script>
