<template>
    <AppPage :title="$t('notFound.title')">
        <div class="py-12 text-center">
            <p class="break-all text-muted">{{ $t('notFound.description', { path: route.path }) }}</p>
            <NuxtLink to="/" class="btn btn-primary mt-4">{{ $t('notFound.back') }}</NuxtLink>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
/** Takes every unknown path, so it gets the layout and the translations that Nuxt's own 404 page lacks. */
const route = useRoute();
</script>
