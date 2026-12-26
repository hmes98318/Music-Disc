<template>
    <component
        :is="to ? NuxtLink : 'button'"
        v-tooltip="label"
        :to="to"
        :type="to ? undefined : 'button'"
        class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors pointer-coarse:size-10 disabled:cursor-not-allowed disabled:opacity-40"
        :class="tone === 'danger' ? 'text-sub hover:enabled:bg-selected hover:enabled:text-danger-text' : 'text-sub hover:enabled:bg-selected hover:enabled:text-header'"
    >
        <Icon :name="icon" class="size-[18px]" />
    </component>
</template>

<script setup lang="ts">
import { resolveComponent } from 'vue';

/** A square button that shows only an icon, with its text on hover. With `to` it is a link. */
withDefaults(
    defineProps<{
        icon: string;
        label: string;
        to?: string;
        tone?: 'default' | 'danger';
    }>(),
    { to: undefined, tone: 'default' },
);

const NuxtLink = resolveComponent('NuxtLink');
</script>
