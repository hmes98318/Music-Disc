<template>
    <component
        :is="to ? NuxtLink : 'button'"
        v-tooltip="label"
        :to="to"
        :type="to ? undefined : 'button'"
        class="flex size-9 shrink-0 items-center justify-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-40"
        :class="toneClass"
    >
        <Icon :name="icon" class="size-4" />
    </component>
</template>

<script setup lang="ts">
import { resolveComponent } from 'vue';

/** A square button that shows only an icon, with its text on hover. With `to` it is a link. */
const props = withDefaults(
    defineProps<{
        icon: string;
        label: string;
        to?: string;
        tone?: 'default' | 'danger' | 'primary';
    }>(),
    { to: undefined, tone: 'default' },
);

const NuxtLink = resolveComponent('NuxtLink');

// `!` on the text colours: the global link colour would otherwise win over them
const toneClass = computed(
    () =>
        ({
            default: 'bg-hover !text-sub hover:!text-snow',
            danger: 'bg-hover !text-sub hover:!text-danger',
            primary: 'bg-blurple !text-white hover:bg-blurple-dark',
        })[props.tone],
);
</script>
