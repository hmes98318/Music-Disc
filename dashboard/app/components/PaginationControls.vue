<template>
    <div class="flex items-center justify-center gap-4">
        <IconButton
            icon="lucide:chevron-left"
            :label="$t('common.previousPage')"
            :disabled="disabled || page <= 1"
            @click="$emit('change', page - 1)"
        />

        <span class="min-w-24 text-center text-sm text-sub">
            <template v-if="totalPages > 0">{{ $t('common.pageOf', { page, total: totalPages }) }}</template>
            <template v-else>{{ $t('common.noPages') }}</template>
        </span>

        <IconButton
            icon="lucide:chevron-right"
            :label="$t('common.nextPage')"
            :disabled="disabled || totalPages === 0 || page >= totalPages"
            @click="$emit('change', page + 1)"
        />
    </div>
</template>

<script setup lang="ts">
defineProps<{
    page: number;
    totalPages: number;
    disabled?: boolean;
}>();

defineEmits<{
    (event: 'change', page: number): void;
}>();
</script>
