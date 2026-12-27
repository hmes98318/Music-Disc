<template>
    <dl class="flex flex-col gap-3 text-sm">
        <div v-for="row in rows" :key="row.label" class="flex justify-between gap-6">
            <dt class="shrink-0 text-muted">{{ row.label }}</dt>
            <dd class="min-w-0 text-right font-medium text-header wrap-anywhere" :class="{ 'font-mono': row.mono }">
                {{ row.value }}
            </dd>
        </div>
    </dl>
</template>

<script setup lang="ts">
/** Names on the left, their values on the right. */
defineProps<{
    rows: { label: string; value: string | number; mono?: boolean }[];
}>();
</script>
