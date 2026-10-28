<template>
    <ul class="px-4 py-4 font-mono text-[13px] leading-[1.7] text-sub">
        <li v-for="record in records" :key="record.cursor" class="flex flex-wrap gap-x-2">
            <span class="text-muted">{{ record.time }}</span>
            <span class="w-11 font-bold uppercase" :class="LEVEL_CLASSES[record.level]">{{ record.level }}</span>
            <span class="w-9 text-muted">{{ record.source === 'main' ? 'main' : `#${record.source}` }}</span>
            <span class="text-blurple-light">{{ record.scope }}</span>
            <span class="wrap-anywhere text-snow">{{ record.message }}</span>
            <span v-for="(value, key) in record.context" :key="key" class="wrap-anywhere whitespace-pre-wrap">
                <span class="text-muted">{{ key }}=</span>{{ formatValue(value) }}
            </span>
            <details v-if="record.error" class="w-full pl-6">
                <summary class="cursor-pointer wrap-anywhere text-danger">
                    {{ record.error.name }}: {{ record.error.message }}
                </summary>
                <pre class="whitespace-pre-wrap wrap-anywhere">{{ record.error.stack }}</pre>
            </details>
        </li>
    </ul>
</template>

<script setup lang="ts">
import type { BotLogRecord } from '~/composables/useApi';

defineProps<{
    records: BotLogRecord[];
}>();

const LEVEL_CLASSES: Record<BotLogRecord['level'], string> = {
    error: 'text-danger',
    warn: 'text-warning',
    info: 'text-info',
    debug: 'text-muted',
};

function formatValue(value: string | number | boolean | null): string {
    return typeof value === 'string' && (value === '' || /[\s="]/.test(value)) ? JSON.stringify(value) : String(value);
}
</script>
