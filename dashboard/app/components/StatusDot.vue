<template>
    <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span class="size-2 shrink-0 rounded-full" :class="TONE_CLASSES[tone].dot" />
        <span :class="TONE_CLASSES[tone].text">{{ label }}</span>
    </span>
</template>

<script setup lang="ts">
import type { StatusTone } from '~/types/StatusDot.types';

/** The one way a state is shown: a dot and its name. The name is coloured only when something is off. */
defineProps<{
    tone: StatusTone;
    label: string;
}>();

const TONE_CLASSES: Record<StatusTone, { dot: string; text: string }> = {
    online: { dot: 'bg-online', text: 'text-text' },
    warning: { dot: 'bg-warning', text: 'text-warning' },
    danger: { dot: 'bg-danger', text: 'text-danger-text' },
    offline: { dot: 'bg-offline', text: 'text-sub' },
};
</script>
