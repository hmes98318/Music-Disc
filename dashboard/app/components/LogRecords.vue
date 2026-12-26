<template>
    <ul class="py-2 font-mono text-[13px] leading-6 text-sub">
        <template v-for="(record, index) in records" :key="record.cursor">
            <!-- The date is shown once, above the records of that day -->
            <li v-if="record.time.slice(0, 10) !== records[index - 1]?.time.slice(0, 10)" class="px-4 pt-1 font-semibold text-muted">
                {{ record.time.slice(0, 10) }}
            </li>
            <li
                class="flex flex-wrap gap-x-2 px-4 hover:bg-surface max-sm:border-b max-sm:border-line max-sm:py-1 sm:grid sm:grid-cols-[6.75rem_3rem_2.75rem_minmax(0,1fr)]"
                :class="ROW_CLASSES[record.level]"
            >
                <span class="text-muted">{{ record.time.slice(11, 23) }}</span>
                <span class="font-bold uppercase" :class="LEVEL_CLASSES[record.level]">{{ record.level }}</span>
                <span class="text-muted">{{ record.source === 'main' ? 'main' : `#${record.source}` }}</span>
                <span class="min-w-0 max-sm:basis-full wrap-anywhere">
                    <span class="text-link">{{ record.scope }}</span>
                    <span class="ml-2 text-header">{{ record.message }}</span>
                    <span v-for="(value, key) in record.context" :key="key" class="ml-2 whitespace-pre-wrap">
                        <span class="text-muted">{{ key }}=</span>{{ formatValue(value) }}
                    </span>
                    <details v-if="record.error">
                        <summary class="cursor-pointer text-danger-text">{{ record.error.name }}: {{ record.error.message }}</summary>
                        <pre class="whitespace-pre-wrap wrap-anywhere">{{ record.error.stack }}</pre>
                    </details>
                </span>
            </li>
        </template>
    </ul>
</template>

<script setup lang="ts">
import type { BotLogRecord } from '~/composables/useApi';

defineProps<{
    records: BotLogRecord[];
}>();

const LEVEL_CLASSES: Record<BotLogRecord['level'], string> = {
    error: 'text-danger-text',
    warn: 'text-warning',
    info: 'text-link',
    debug: 'text-muted',
};

const ROW_CLASSES: Record<BotLogRecord['level'], string> = {
    error: 'bg-danger/10',
    warn: 'bg-warning/10',
    info: '',
    debug: '',
};

function formatValue(value: string | number | boolean | null): string {
    return typeof value === 'string' && (value === '' || /[\s="]/.test(value)) ? JSON.stringify(value) : String(value);
}
</script>
