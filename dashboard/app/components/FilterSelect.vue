<template>
    <div class="relative">
        <select
            v-model="model"
            :aria-label="label"
            class="w-full cursor-pointer appearance-none rounded-xl border border-line bg-input-bg py-2 pl-4 pr-10 text-sm text-snow outline-none focus:border-blurple"
        >
            <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <Icon
            name="lucide:chevron-down"
            class="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        />
    </div>
</template>

<script setup lang="ts">
/** A dropdown of a filter bar. The empty value stands for no filtering. */
defineProps<{
    label: string;
    options: { value: string; label: string }[];
}>();

const model = defineModel<string>({ required: true });
</script>
