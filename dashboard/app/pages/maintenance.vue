<template>
    <AppPage :title="$t('common.maintenance')">
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <PageSection :title="$t('maintenance.modeTitle')">
                <template #meta>
                    <StatusDot
                        v-if="modeEnabled !== null"
                        class="font-normal"
                        :tone="modeEnabled ? 'warning' : 'offline'"
                        :label="modeEnabled ? $t('maintenance.modeOn') : $t('maintenance.modeOff')"
                    />
                </template>
                <p class="mb-4 text-sm text-sub">{{ $t('maintenance.modeDesc') }}</p>
                <button
                    type="button"
                    class="btn"
                    :class="modeEnabled ? 'btn-secondary' : 'btn-warning'"
                    :disabled="modeLoading || modeEnabled === null"
                    @click="toggleMode"
                >
                    <ButtonLabel :loading="modeLoading">
                        {{ modeEnabled ? $t('maintenance.disableMode') : $t('maintenance.enableMode') }}
                    </ButtonLabel>
                </button>
            </PageSection>

            <PageSection :title="$t('maintenance.noticeTitle')">
                <p class="mb-4 text-sm text-sub">{{ $t('maintenance.noticeDesc') }}</p>
                <button type="button" class="btn btn-primary" :disabled="loading" @click="sendNotice">
                    <ButtonLabel :loading="loading">{{ $t('maintenance.sendNotice') }}</ButtonLabel>
                </button>
            </PageSection>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useConfirm } from '~/composables/useConfirm';

const api = useApi();
const { confirm } = useConfirm();
const { t } = useI18n();
const toast = useToast();

const loading = ref(false);

// null until the state is known, so the button never offers the wrong action
const modeEnabled = ref<boolean | null>(null);
const modeLoading = ref(false);

async function loadMode() {
    try {
        modeEnabled.value = (await api.getMaintenanceMode()).enabled;
    } catch {
        toast.danger(t('maintenance.modeLoadFailed'));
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

    try {
        const result = await api.setMaintenanceMode(enable);
        modeEnabled.value = result.enabled;
        // The shards that are not running apply the saved mode when they start
        if (result.pendingShardIds.length > 0) {
            toast.warning(t('maintenance.modeNotApplied', { shards: result.pendingShardIds.join(', ') }));
        } else {
            toast.success(t(enable ? 'maintenance.modeEnabled' : 'maintenance.modeDisabled'));
        }
    } catch {
        // The mode is only saved when the request succeeds: show what is stored
        await loadMode();
        toast.danger(t('maintenance.modeFailed'));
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

    try {
        const res = await api.createMaintenanceNotice();
        if (res.offlineShardIds.length > 0) {
            toast.warning(t('maintenance.noticeSentPartial', { count: res.sentGuildCount, shards: res.offlineShardIds.join(', ') }));
        } else {
            toast.success(t('maintenance.noticeSent', { count: res.sentGuildCount }));
        }
    } catch {
        toast.danger(t('maintenance.noticeFailed'));
    } finally {
        loading.value = false;
    }
}
</script>
