<template>
    <div class="h-full" :class="flush ? 'flex min-h-0 flex-col' : 'overflow-y-auto'">
        <div :class="flush ? 'contents' : 'mx-auto max-w-360 p-4 md:p-8'">
            <header :class="flush ? 'shrink-0 px-4 pt-4 md:px-8 md:pt-8' : ''">
                <NuxtLink v-if="backTo" :to="backTo" class="link mb-3 inline-flex items-center gap-1.5 text-sm">
                    <Icon name="lucide:arrow-left" class="size-4" />
                    {{ backLabel }}
                </NuxtLink>

                <div class="mb-6 flex flex-wrap items-start justify-between gap-3">
                    <!-- As wide as its text, so that the actions wrap to a line of their own before the title is squeezed -->
                    <div class="min-w-0 flex-auto">
                        <div class="flex min-h-10 items-center gap-3">
                            <h1 class="truncate text-xl font-bold text-header">{{ title }}</h1>
                            <span v-if="$slots.meta" class="flex shrink-0 items-center text-sm"><slot name="meta" /></span>
                        </div>
                        <p v-if="description" class="mt-1 text-sm text-sub">{{ description }}</p>
                        <slot name="subtitle" />
                    </div>
                    <div class="ml-auto flex min-h-10 shrink-0 items-center gap-3">
                        <slot name="actions" />
                    </div>
                </div>
            </header>

            <slot />
        </div>
    </div>
</template>

<script setup lang="ts">
/** The frame of a page: its title and actions over the content. */
defineProps<{
    title: string;
    description?: string;
    /** The list a detail page belongs to */
    backTo?: string;
    backLabel?: string;
    /** For a console: it fills the rest of the window at full width and handles its own spacing and scrolling */
    flush?: boolean;
}>();
</script>
