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
                class="rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50"
                :class="modeEnabled ? 'bg-online/80 hover:bg-online' : 'bg-warning/80 hover:bg-warning'"
                :disabled="modeLoading || modeEnabled === null"
                @click="toggleMode"
            >
                <ButtonLabel :loading="modeLoading">
                    {{ modeEnabled ? $t('maintenance.disableMode') : $t('maintenance.enableMode') }}
                </ButtonLabel>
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
                class="rounded-xl bg-blurple px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blurple-dark disabled:opacity-50"
                :disabled="loading"
                @click="sendNotice"
            >
                <ButtonLabel :loading="loading">
                    {{ $t('maintenance.sendNotice') }}
                </ButtonLabel>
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
        const result = await api.setMaintenanceMode(enable);
        modeEnabled.value = result.enabled;
        // The shards that are not running apply the saved mode when they start
        modeMsg.value = result.pendingShardIds.length > 0
            ? t('maintenance.modeNotApplied', { shards: result.pendingShardIds.join(', ') })
            : t(enable ? 'maintenance.modeEnabled' : 'maintenance.modeDisabled');
        modeSuccess.value = result.pendingShardIds.length === 0;
    } catch {
        // The mode is only saved when the request succeeds: show what is stored
        await loadMode();
        modeMsg.value = t('maintenance.modeFailed');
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
        resultMsg.value = res.offlineShardIds.length > 0
            ? t('maintenance.noticeSentPartial', { count: res.sentGuildCount, shards: res.offlineShardIds.join(', ') })
            : t('maintenance.noticeSent', { count: res.sentGuildCount });
        resultSuccess.value = res.offlineShardIds.length === 0;
    } catch {
        resultMsg.value = t('maintenance.noticeFailed');
        resultSuccess.value = false;
    } finally {
        loading.value = false;
    }
}
</script>
