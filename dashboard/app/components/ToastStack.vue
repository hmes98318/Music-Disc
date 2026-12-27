<template>
    <!-- Above the dialog, whose backdrop would otherwise hide what just happened -->
    <TransitionGroup
        tag="ol"
        aria-live="polite"
        class="pointer-events-none fixed inset-x-4 bottom-4 z-[1050] flex flex-col gap-2 md:inset-x-auto md:bottom-6 md:right-6 md:w-96"
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="translate-y-2 opacity-0"
        leave-active-class="transition duration-150 ease-in"
        leave-to-class="opacity-0"
    >
        <ToastItem v-for="toast in toasts" :key="toast.key" :toast="toast" />
    </TransitionGroup>
</template>

<script setup lang="ts">
const { toasts } = useToast();
</script>
