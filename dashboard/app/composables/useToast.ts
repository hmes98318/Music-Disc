import { readonly, ref } from 'vue';

import type { Toast, ToastOptions } from '~/types/Toast.types';

/** The most that are shown at once: the oldest gives way */
const LIMIT = 4;

/** Shared across the entire SPA instance, so that a toast outlives the page that raised it */
const toasts = ref<Toast[]>([]);

/** The short notices in the corner of the window that tell how an operation went. `ToastStack` draws them. */
export function useToast() {
    /** Shows a toast, or updates the one with the same key in place */
    function show({ key, busy = false, ...options }: ToastOptions): void {
        const identity = key ?? `${options.tone}:${options.message}`;
        const shown = toasts.value.find((toast) => toast.key === identity);

        if (shown) {
            Object.assign(shown, options, { busy, revision: shown.revision + 1 });
            return;
        }

        toasts.value = [...toasts.value, { ...options, busy, key: identity, revision: 0 }].slice(-LIMIT);
    }

    function dismiss(key: string): void {
        toasts.value = toasts.value.filter((toast) => toast.key !== key);
    }

    function clear(): void {
        toasts.value = [];
    }

    return {
        toasts: readonly(toasts),
        show,
        dismiss,
        clear,
        success: (message: string) => show({ tone: 'success', message }),
        warning: (message: string) => show({ tone: 'warning', message }),
        danger: (message: string) => show({ tone: 'danger', message }),
    };
}
