<template>
    <a :href="href" target="_blank" rel="noopener noreferrer" class="group/external inline-flex min-w-0 items-center gap-1.5 hover:underline">
        <span class="min-w-0 wrap-anywhere"><slot /></span>
        <!-- Shows where the link goes only when it is pointed at or focused; it keeps its place either way -->
        <Icon
            name="lucide:external-link"
            class="size-3.5 shrink-0 text-muted opacity-0 transition-opacity group-hover/external:opacity-100 group-focus-visible/external:opacity-100"
        />
    </a>
</template>

<script setup lang="ts">
/** A link to another site, opened in a new tab. It takes the colour of the text around it. */
defineProps<{
    href: string;
}>();
</script>
