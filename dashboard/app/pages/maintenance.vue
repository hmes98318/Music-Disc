<template>
    <div>
        <h1 class="mb-6 font-display text-xl font-extrabold tracking-wide text-snow">{{ $t('common.maintenance') }}</h1>

        <div class="mb-6 max-w-140 rounded-2xl bg-panel p-8 shadow">
            <div class="mb-1 flex items-center gap-3">
                <h2 class="text-[13px] font-semibold tracking-wide text-muted">{{ $t('maintenance.modeTitle') }}</h2>
                <span
                    v-if="modeEnabled !== null"
                    class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    :class="modeEnabled ? 'bg-warning/15 text-warning' : 'bg-online/15 text-online'"
                >
                    {{ modeEnabled ? $t('maintenance.modeOn') : $t('maintenance.modeOff') }}
                </span>
            </div>
            <p class="mb-6 text-sm leading-relaxed text-sub">
                {{ $t('maintenance.modeDesc') }}
            </p>

            <button
                class="flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50"
                :class="modeEnabled ? 'bg-online/80 hover:bg-online' : 'bg-warning/80 hover:bg-warning'"
                :disabled="modeLoading || modeEnabled === null"
                @click="toggleMode"
            >
                <span
                    v-if="modeLoading"
                    class="inline-block size-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
                <Icon v-else :name="modeEnabled ? 'lucide:play' : 'lucide:wrench'" class="size-4" />
                {{ modeEnabled ? $t('maintenance.disableMode') : $t('maintenance.enableMode') }}
            </button>

            <p
                v-if="modeMsg"
                class="mt-4 flex items-center gap-2 text-sm"
                :class="modeSuccess ? 'text-online' : 'text-danger'"
            >
                <Icon :name="modeSuccess ? 'lucide:check-circle' : 'lucide:alert-circle'" class="size-4 shrink-0" />
                {{ modeMsg }}
            </p>
        </div>

        <div class="max-w-140 rounded-2xl bg-panel p-8 shadow">
            <h2 class="mb-1 text-[13px] font-semibold tracking-wide text-muted">{{ $t('maintenance.noticeTitle') }}</h2>
            <p class="mb-6 text-sm leading-relaxed text-sub">
                {{ $t('maintenance.noticeDesc') }}
            </p>

            <button
                class="flex items-center gap-2 rounded-xl bg-blurple px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blurple-dark disabled:opacity-50"
                :disabled="loading"
                @click="sendNotice"
            >
                <span
                    v-if="loading"
                    class="inline-block size-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
                <Icon v-else name="lucide:megaphone" class="size-4" />
                {{ $t('maintenance.sendNotice') }}
            </button>

            <p
                v-if="resultMsg"
                class="mt-4 flex items-center gap-2 text-sm"
                :class="resultSuccess ? 'text-online' : 'text-danger'"
            >
                <Icon :name="resultSuccess ? 'lucide:check-circle' : 'lucide:alert-circle'" class="size-4 shrink-0" />
                {{ resultMsg }}
            </p>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ApiError } from '~/composables/useApi';
import { useConfirm } from '~/composables/useConfirm';

const api = useApi();
const { confirm } = useConfirm();
const { t } = useI18n();

const loading = ref(false);
const resultMsg = ref('');
const resultSuccess = ref(true);

// null until the state is known, so the button never offers the wrong action
const modeEnabled = ref<boolean | null>(null);
const modeLoading = ref(false);
const modeMsg = ref('');
const modeSuccess = ref(true);

async function loadMode() {
    try {
        modeEnabled.value = (await api.getMaintenanceMode()).enabled;
    } catch {
        modeMsg.value = t('maintenance.modeLoadFailed');
        modeSuccess.value = false;
    }
}

async function toggleMode() {
    const enable = !modeEnabled.value;
    const confirmed = await confirm({
        title: t(enable ? 'maintenance.enableConfirmTitle' : 'maintenance.disableConfirmTitle'),
        message: t(enable ? 'maintenance.enableConfirmMessage' : 'maintenance.disableConfirmMessage'),
        confirmLabel: t('common.apply'),
        cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;

    modeLoading.value = true;
    modeMsg.value = '';

    try {
        modeEnabled.value = (await api.setMaintenanceMode(enable)).enabled;
        modeMsg.value = t(enable ? 'maintenance.modeEnabled' : 'maintenance.modeDisabled');
        modeSuccess.value = true;
    } catch (error) {
        // The flag may have been saved even though a shard did not answer: show what is stored
        await loadMode();
        modeMsg.value = error instanceof ApiError && error.code === 'MAINTENANCE_MODE_NOT_APPLIED'
            ? t('maintenance.modeNotApplied')
            : t('maintenance.modeFailed');
        modeSuccess.value = false;
    } finally {
        modeLoading.value = false;
    }
}

onMounted(loadMode);

async function sendNotice() {
    const confirmed = await confirm({
        title: t('maintenance.confirmTitle'),
        message: t('maintenance.confirmMessage'),
        confirmLabel: t('common.send'),
        cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;

    loading.value = true;
    resultMsg.value = '';

    try {
        const res = await api.createMaintenanceNotice();
        resultMsg.value = t('maintenance.noticeSent', { count: res.sentGuildCount });
        resultSuccess.value = true;
    } catch {
        resultMsg.value = t('maintenance.noticeFailed');
        resultSuccess.value = false;
    } finally {
        loading.value = false;
    }
}
</script>
