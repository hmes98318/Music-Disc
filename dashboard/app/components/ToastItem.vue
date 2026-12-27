<template>
    <li
        class="pointer-events-auto flex items-center gap-3 rounded-lg border border-line bg-float py-3.5 pl-4 pr-2.5 shadow-xl"
        :role="toast.tone === 'danger' ? 'alert' : 'status'"
        @mouseenter="stopTimer"
        @mouseleave="startTimer"
        @focusin="stopTimer"
        @focusout="startTimer"
    >
        <span v-if="toast.busy" class="spinner size-5 shrink-0" />
        <Icon v-else :name="style.icon" class="size-5 shrink-0" :class="style.colour" />
        <p class="min-w-0 flex-1 text-base text-text wrap-anywhere">{{ toast.message }}</p>
        <button
            type="button"
            class="-my-1 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-selected hover:text-header"
            :aria-label="$t('common.close')"
            @click="dismiss(toast.key)"
        >
            <Icon name="lucide:x" class="size-[18px]" />
        </button>
    </li>
</template>

<script setup lang="ts">
import type { Toast, ToastTone } from '~/types/Toast.types';

const props = defineProps<{
    toast: Toast;
}>();

/** How long good news stays. Anything else waits to be closed, so that it is not missed. */
const LIFETIME = 4_000;

const STYLES: Record<ToastTone, { icon: string; colour: string }> = {
    success: { icon: 'lucide:circle-check', colour: 'text-online' },
    warning: { icon: 'lucide:triangle-alert', colour: 'text-warning' },
    danger: { icon: 'lucide:circle-x', colour: 'text-danger' },
    info: { icon: 'lucide:info', colour: 'text-link' },
};

const { dismiss } = useToast();
const style = computed(() => STYLES[props.toast.tone]);

let timer: ReturnType<typeof setTimeout> | undefined;

function stopTimer(): void {
    clearTimeout(timer);
}

function startTimer(): void {
    stopTimer();
    if (props.toast.tone === 'success') timer = setTimeout(() => dismiss(props.toast.key), LIFETIME);
}

watch(() => props.toast.revision, startTimer, { immediate: true });
onBeforeUnmount(stopTimer);
</script>
