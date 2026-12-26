<template>
    <AppPage :title="$t('shards.title')" :description="$t('shards.desc')">
        <template #actions>
            <LiveStatus :updated-at="updatedAt" :failed="Boolean(shardsStore.error)" />
            <button type="button" class="btn btn-secondary" :disabled="shardsStore.busy || shardsStore.items.length === 0" @click="restartAll">
                {{ $t('shards.restartAll') }}
            </button>
        </template>

        <div v-if="shardsStore.loading" class="flex justify-center py-12"><span class="spinner" /></div>

        <p v-else-if="shardsStore.error && shardsStore.items.length === 0" class="notice notice-danger">
            {{ $t('common.failedToLoad') }}
        </p>

        <div v-else class="flex flex-col gap-6">
            <p v-if="!shardsStore.gateway" class="text-sm text-muted">{{ $t('shards.gateway.unavailable') }}</p>
            <dl v-else class="flex flex-wrap gap-x-12 gap-y-4">
                <div v-for="item in gatewayItems" :key="item.label">
                    <dt class="text-[13px] text-muted">{{ item.label }}</dt>
                    <dd class="mt-1 text-base font-semibold tabular-nums text-header">{{ item.value }}</dd>
                </div>
            </dl>

            <p
                v-if="shardsStore.gateway && shardsStore.gateway.recommendedShards > shardsStore.gateway.currentShards"
                class="notice notice-warning"
            >
                <Icon name="lucide:triangle-alert" class="size-4 shrink-0 text-warning" />
                {{
                    $t('shards.gateway.moreRecommended', {
                        recommended: shardsStore.gateway.recommendedShards,
                        running: shardsStore.gateway.currentShards,
                    })
                }}
            </p>

            <div class="card !p-3">
                <div class="overflow-x-auto">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>{{ $t('shards.table.shard') }}</th>
                                <th>{{ $t('common.status') }}</th>
                                <th class="num max-sm:hidden">{{ $t('shards.table.servers') }}</th>
                                <th class="num max-md:hidden">{{ $t('shards.table.players') }}</th>
                                <th class="num">{{ $t('shards.table.ping') }}</th>
                                <th class="num max-lg:hidden">{{ $t('shards.table.memory') }}</th>
                                <th class="num max-lg:hidden">{{ $t('shards.table.cpu') }}</th>
                                <th class="num max-xl:hidden">{{ $t('shards.table.loop') }}</th>
                                <th class="num max-xl:hidden">{{ $t('common.uptime') }}</th>
                                <th class="num">{{ $t('shards.table.actions') }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="shard in shardsStore.items"
                                :key="shard.id"
                                class="clickable"
                                :class="shardRowClass(shard)"
                                @click="navigateTo(`/shards/${shard.id}`)"
                            >
                                <td>
                                    <span class="inline-flex items-center gap-2">
                                        <NuxtLink :to="`/shards/${shard.id}`" class="link font-mono" @click.stop>{{ shard.id }}</NuxtLink>
                                        <span v-if="isOperating(shard)" class="spinner spinner-sm" />
                                    </span>
                                </td>
                                <td><ShardStatusBadge :status="shard.status" :unresponsive="shard.unresponsive" /></td>
                                <td class="num max-sm:hidden">{{ shard.stats?.guilds ?? '-' }}</td>
                                <td class="num max-md:hidden">{{ shardPlayersText(shard) }}</td>
                                <td class="num">{{ shardPing(shard) }}</td>
                                <td class="num max-lg:hidden">{{ running(shard) && shard.stats ? formatMegabytes(shard.stats.memory.rss) : '-' }}</td>
                                <td class="num max-lg:hidden">{{ running(shard) && shard.stats ? `${shard.stats.cpuPercent.toFixed(1)}%` : '-' }}</td>
                                <td class="num max-xl:hidden" :class="{ 'text-warning': slowLoop(shard) }">
                                    {{ running(shard) && shard.stats ? `${shard.stats.eventLoop.p99Ms.toFixed(1)} ms` : '-' }}
                                </td>
                                <td class="num max-xl:hidden">
                                    {{ running(shard) && shard.startedAt ? formatDuration(Date.now() - Date.parse(shard.startedAt)) : '-' }}
                                </td>
                                <td @click.stop>
                                    <div class="flex justify-end gap-1">
                                        <IconButton
                                            :icon="running(shard) ? 'lucide:rotate-cw' : 'lucide:play'"
                                            :label="running(shard) ? $t('shards.restart') : $t('shards.start')"
                                            :disabled="shardsStore.busy"
                                            @click="restartOne(shard)"
                                        />
                                        <IconButton
                                            v-if="canStopShard(shard)"
                                            icon="lucide:square"
                                            tone="danger"
                                            :label="$t('shards.stop')"
                                            :disabled="shardsStore.busy"
                                            @click="stopOne(shard)"
                                        />
                                        <!-- Keeps the start or restart button in the same column on a shard that cannot be stopped -->
                                        <span v-else class="size-9 pointer-coarse:size-10" aria-hidden="true" />
                                    </div>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import type { ShardInfo } from '~/composables/useApi';

const shardsStore = useShardsStore();
const { t } = useI18n();
const { restartOne, stopOne, restartAll } = useShardActions();
const { updatedAt } = useAutoRefresh(5_000, shardsStore.fetch);

const running = isShardRunning;

/** The shard the running operation is working on */
function isOperating(shard: ShardInfo): boolean {
    const operation = shardsStore.operation;
    return operation?.state === 'running' && operation.current === shard.id;
}

function slowLoop(shard: ShardInfo): boolean {
    return running(shard) && (shard.stats?.eventLoop.p99Ms ?? 0) > 100;
}

const gatewayItems = computed(() => {
    const gateway = shardsStore.gateway;
    if (!gateway) return [];

    return [
        { label: t('shards.gateway.recommended'), value: gateway.recommendedShards },
        { label: t('shards.gateway.sessionsLeft'), value: `${gateway.sessionStart.remaining} / ${gateway.sessionStart.total}` },
        { label: t('shards.gateway.resetsAt'), value: formatISODateTime(gateway.sessionStart.resetAt) },
    ];
});
</script>
