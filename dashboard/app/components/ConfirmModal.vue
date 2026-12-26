<template>
    <Teleport to="body">
        <Transition
            enter-active-class="transition duration-150 ease-out"
            enter-from-class="opacity-0"
            leave-active-class="transition duration-150 ease-in"
            leave-to-class="opacity-0"
        >
            <div
                v-if="isOpen"
                class="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4"
                @click.self="handleCancel"
                @keydown.escape.stop="handleCancel"
                @keydown.tab="keepFocus"
            >
                <div
                    ref="dialogRef"
                    class="w-full max-w-[440px] overflow-hidden rounded-lg bg-bg shadow-2xl"
                    role="alertdialog"
                    :aria-labelledby="titleId"
                    :aria-describedby="messageId"
                    aria-modal="true"
                >
                    <div class="flex items-center justify-between gap-3 px-4 pt-4">
                        <h2 :id="titleId" class="text-base font-bold text-header">{{ dialogTitle }}</h2>
                        <IconButton icon="lucide:x" :label="$t('common.close')" @click="handleCancel" />
                    </div>

                    <p :id="messageId" class="px-4 pb-5 pt-2 text-sm text-sub">{{ dialogMessage }}</p>

                    <div class="flex justify-end gap-2 bg-surface px-4 py-3">
                        <button ref="cancelButtonRef" type="button" class="btn btn-secondary" @click="handleCancel">
                            {{ cancelLabel }}
                        </button>
                        <button type="button" class="btn btn-danger-fill" @click="handleConfirm">
                            {{ confirmLabel }}
                        </button>
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue';
import { useConfirm } from '~/composables/useConfirm';

const {
    isOpen,
    dialogTitle,
    dialogMessage,
    confirmLabel,
    cancelLabel,
    handleConfirm,
    handleCancel,
} = useConfirm();

// Unique ids for the labels — no collisions if several dialogs ever render
const titleId = useId();
const messageId = useId();

const dialogRef = ref<HTMLElement | null>(null);
const cancelButtonRef = ref<HTMLButtonElement | null>(null);

// Track previously focused element to restore focus on close
let previousFocus: HTMLElement | null = null;

// Focus moves into the dialog on the choice that changes nothing, so that Enter alone does no harm
watch(isOpen, async (opened) => {
    if (opened) {
        previousFocus = document.activeElement as HTMLElement | null;
        await nextTick();
        cancelButtonRef.value?.focus();
    } else {
        previousFocus?.focus();
        previousFocus = null;
    }
});

/** Keeps Tab inside the dialog */
function keepFocus(event: KeyboardEvent): void {
    const buttons = [...(dialogRef.value?.querySelectorAll('button') ?? [])];
    const first = buttons[0];
    const last = buttons.at(-1);
    const next = event.shiftKey ? (document.activeElement === first ? last : null) : document.activeElement === last ? first : null;

    if (next) {
        event.preventDefault();
        next.focus();
    }
}
</script>
