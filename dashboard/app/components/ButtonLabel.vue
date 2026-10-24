<template>
    <span class="relative inline-flex items-center justify-center">
        <span :class="{ invisible: loading }"><slot /></span>
        <span
            v-if="loading"
            class="absolute inline-block size-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
        />
    </span>
</template>

<script setup lang="ts">
/** The text of a button. While the button works a spinner takes its place, and the button keeps its width. */
defineProps<{
    loading?: boolean;
}>();
</script>
