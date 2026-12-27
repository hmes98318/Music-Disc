<template>
    <section class="card">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 class="group/title flex min-w-0 items-center gap-2 text-sm font-semibold text-sub">
                <ExternalLink v-if="titleHref" :href="titleHref">{{ title }}</ExternalLink>
                <template v-else>{{ title }}</template>
                <slot name="meta" />
            </h2>
            <div class="flex shrink-0 items-center gap-3 text-[13px]">
                <slot name="actions" />
            </div>
            <p v-if="description" class="w-full text-[13px] text-muted">{{ description }}</p>
        </div>
        <slot />
    </section>
</template>

<script setup lang="ts">
/** One subject of a page, in its own card. */
defineProps<{
    title: string;
    description?: string;
    /** The documentation of the subject, which the title then links to */
    titleHref?: string;
}>();
</script>
