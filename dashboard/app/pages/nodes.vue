<template>
    <AppPage :title="$t('nodes.title')">
        <template #actions>
            <LiveStatus :updated-at="updatedAt" :failed="Boolean(nodesStore.error)" />
        </template>

        <div v-if="nodesStore.loading" class="flex justify-center py-12"><span class="spinner" /></div>

        <p v-else-if="nodesStore.items.length === 0" class="py-12 text-center text-muted">
            {{ nodesStore.error ? $t('common.failedToLoad') : $t('nodes.emptyNodes') }}
        </p>

        <div v-else class="card !p-3">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>{{ $t('nodes.node') }}</th>
                        <th>{{ $t('common.status') }}</th>
                        <th class="num">{{ $t('nodes.ping') }}</th>
                        <th class="num">{{ $t('nodes.players') }}</th>
                        <th class="num max-lg:hidden">{{ $t('nodes.cpuSystem') }}</th>
                        <th class="num max-lg:hidden">{{ $t('nodes.cpuLavalink') }}</th>
                        <th class="num max-md:hidden">{{ $t('common.ram') }}</th>
                        <th class="num max-xl:hidden">{{ $t('common.uptime') }}</th>
                        <th class="num max-sm:hidden">{{ $t('nodes.version') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <template v-for="node in nodesStore.items" :key="node.id">
                        <tr class="clickable" :class="isNodeConnected(node) ? '' : 'row-danger'" @click="toggle(node.id)">
                            <td>
                                <button type="button" class="flex cursor-pointer items-center gap-1.5 text-header" :aria-expanded="opened.has(node.id)">
                                    <Icon :name="opened.has(node.id) ? 'lucide:chevron-down' : 'lucide:chevron-right'" class="size-4 shrink-0 text-muted" />
                                    <span class="text-left font-medium wrap-anywhere">{{ node.id }}</span>
                                </button>
                            </td>
                            <td><StatusDot :tone="nodeTone(node)" :label="$t(nodeStateKey(node))" /></td>
                            <td class="num">{{ nodePing(node) }}</td>
                            <td class="num">{{ nodePlayers(node) }}</td>
                            <td class="num max-lg:hidden">{{ formatLoad(nodeStats(node).cpu?.systemLoad) }}</td>
                            <td class="num max-lg:hidden">{{ formatLoad(nodeStats(node).cpu?.lavalinkLoad) }}</td>
                            <td class="num max-md:hidden">{{ memoryText(node) }}</td>
                            <td class="num max-xl:hidden">{{ uptimeText(node) }}</td>
                            <td class="num max-sm:hidden">{{ nodeInfo(node).version?.semver ?? '-' }}</td>
                        </tr>
                        <tr v-if="opened.has(node.id)" class="hover:!bg-transparent">
                            <td colspan="9" class="!px-8 !py-4">
                                <p v-if="!isNodeConnected(node)" class="text-muted">{{ $t('nodes.notConnected') }}</p>
                                <div v-else class="grid grid-cols-1 items-start gap-x-8 lg:grid-cols-2">
                                    <KeyValueList :rows="runtimeRows(node)" />
                                    <KeyValueList :rows="featureRows(node)" />
                                </div>
                            </td>
                        </tr>
                    </template>
                </tbody>
            </table>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import type { NodeStatus } from '~/composables/useApi';

const nodesStore = useNodesStore();
const { t } = useI18n();
const { updatedAt } = useAutoRefresh(10_000, nodesStore.fetch);

const opened = ref(new Set<string>());

// With a single node there is nothing to compare: show all of it
const stopOpening = watch(
    () => nodesStore.items,
    (items) => {
        if (items.length === 0) return;
        if (items.length === 1) toggle(items[0]!.id);
        queueMicrotask(() => stopOpening());
    },
    { immediate: true },
);

function toggle(id: string): void {
    const next = new Set(opened.value);
    if (!next.delete(id)) next.add(id);
    opened.value = next;
}

function memoryText(node: NodeStatus): string {
    const used = nodeStats(node).memory?.used;
    const percent = nodeMemoryPercent(node);
    return used === undefined || percent === undefined ? '-' : `${formatMegabytes(used)} (${percent}%)`;
}

function uptimeText(node: NodeStatus): string {
    const uptime = nodeStats(node).uptime;
    return uptime === undefined ? '-' : formatDuration(uptime);
}

/** A commit hash is shortened; only a version number gets the "v" */
function pluginText(plugin: { name: string; version: string }): string {
    const version = /^\d+\./.test(plugin.version) ? `v${plugin.version}` : plugin.version.slice(0, 7);
    return `${plugin.name} ${version}`;
}

function runtimeRows(node: NodeStatus) {
    const info = nodeInfo(node);
    const reservable = nodeStats(node).memory?.reservable;

    return [
        { label: t('nodes.version'), value: info.version?.semver ?? '-' },
        { label: t('nodes.lavaplayer'), value: info.lavaplayer ?? '-' },
        { label: t('nodes.jvm'), value: info.jvm ?? '-' },
        { label: t('nodes.cpuCores'), value: nodeStats(node).cpu?.cores ?? '-' },
        { label: t('nodes.memoryLimit'), value: reservable === undefined ? '-' : formatMegabytes(reservable) },
        { label: t('common.uptime'), value: uptimeText(node) },
        { label: t('nodes.branch'), value: info.git?.branch ?? '-', mono: true },
        { label: t('nodes.commit'), value: info.git?.commit ?? '-', mono: true },
        { label: t('nodes.build'), value: info.buildTime === undefined ? '-' : formatISODateTime(info.buildTime) },
    ];
}

function featureRows(node: NodeStatus) {
    const info = nodeInfo(node);

    return [
        { label: t('nodes.plugins'), value: info.plugins?.map(pluginText).join(', ') || '-' },
        { label: t('nodes.sources'), value: info.sourceManagers?.join(', ') || '-' },
        { label: t('nodes.filters'), value: info.filters?.join(', ') || '-' },
    ];
}
</script>
