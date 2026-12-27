<template>
    <button
        v-if="canCopy"
        v-tooltip="label"
        type="button"
        class="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-selected hover:text-header"
        @click.stop="copy"
    >
        <Icon name="lucide:copy" class="size-3.5" />
    </button>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

/** A button that copies a text and says how that went */
const props = defineProps<{
    text: string;
    label: string;
}>();

const { t } = useI18n();
const toast = useToast();
// The browser only offers the clipboard to pages served over HTTPS or from localhost
const canCopy = Boolean(navigator.clipboard);

async function copy(): Promise<void> {
    try {
        await navigator.clipboard.writeText(props.text);
        toast.success(t('common.copied'));
    } catch {
        toast.danger(t('common.copyFailed'));
    }
}
</script>
