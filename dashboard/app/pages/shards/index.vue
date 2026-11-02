<template>
    <div>
        <!-- Header -->
        <div class="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div>
                <h1 class="font-display text-xl font-extrabold tracking-wide text-snow">{{ $t('shards.title') }}</h1>
                <p class="mt-1 text-sm text-sub">{{ $t('shards.desc') }}</p>
            </div>
            <div class="flex items-center gap-3">
                <span class="rounded-full bg-blurple/15 px-3 py-1 text-xs font-medium text-blurple-light">
                    {{ $t('index.refreshIn', { countdown }) }}
                </span>
                <button
                    type="button"
                    class="rounded-xl bg-blurple px-4 py-2 text-sm font-semibold text-white transition hover:bg-blurple-dark disabled:cursor-not-allowed disabled:opacity-50"
                    :disabled="shardsStore.busy || shardsStore.items.length === 0"
                    @click="restartAll"
                >
                    {{ $t('shards.restartAll') }}
                </button>
            </div>
        </div>

        <!-- Loading -->
        <div v-if="shardsStore.loading" class="flex min-h-50 items-center justify-center">
            <span class="inline-block size-8 animate-spin rounded-full border-[3px] border-line border-t-blurple" />
        </div>

        <!-- Error -->
        <div v-else-if="shardsStore.error && shardsStore.items.length === 0" class="text-center text-sm text-danger">
            {{ $t('common.failedToLoad') }}
        </div>

        <template v-else>
            <!-- Operation and action result -->
            <ShardOperationBanner />
            <p v-if="actionError" class="mb-4 rounded-xl bg-danger/15 px-4 py-2.5 text-sm text-danger">
                {{ actionError }}
            </p>

            <!-- Overview: the state of the shards, and what Discord allows -->
            <div class="mb-6 rounded-2xl bg-panel p-5 shadow">
                <dl class="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div v-for="stat in stats" :key="stat.label">
                        <dt class="text-[11px] font-semibold tracking-wide text-muted">{{ stat.label }}</dt>
                        <dd class="mt-1 text-xl font-bold tabular-nums text-snow">{{ stat.value }}</dd>
                    </div>
                </dl>

                <div class="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-line pt-3 text-xs text-muted">
                    <p v-if="!shardsStore.gateway">{{ $t('shards.gateway.unavailable') }}</p>
                    <template v-else>
                        <p>
                            {{ $t('shards.gateway.recommended') }}
                            <span class="ml-1 font-semibold text-snow">{{ shardsStore.gateway.recommendedShards }}</span>
                        </p>
                        <p>
                            {{ $t('shards.gateway.sessionsLeft') }}
                            <span class="ml-1 font-semibold text-snow">
                                {{ shardsStore.gateway.sessionStart.remaining }} / {{ shardsStore.gateway.sessionStart.total }}
                            </span>
                        </p>
                        <p>
                            {{ $t('shards.gateway.resetsAt') }}
                            <span class="ml-1 font-semibold text-snow">
                                {{ formatISODateTime(shardsStore.gateway.sessionStart.resetAt) }}
                            </span>
                        </p>
                    </template>
                </div>

                <p
                    v-if="shardsStore.gateway && shardsStore.gateway.recommendedShards > shardsStore.gateway.currentShards"
                    class="mt-3 flex items-start gap-2 rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning"
                >
                    <Icon name="lucide:triangle-alert" class="mt-px size-4 shrink-0" />
                    {{
                        $t('shards.gateway.moreRecommended', {
                            recommended: shardsStore.gateway.recommendedShards,
                            running: shardsStore.gateway.currentShards,
                        })
                    }}
                </p>
            </div>

            <!-- Shards -->
            <div class="overflow-x-auto rounded-2xl bg-panel shadow">
                <table class="w-full whitespace-nowrap text-left text-sm tabular-nums">
                    <thead>
                        <tr class="border-b border-line text-[11px] font-semibold tracking-wide text-muted">
                            <th class="px-3 py-3">{{ $t('shards.table.shard') }}</th>
                            <th class="px-3 py-3">{{ $t('common.status') }}</th>
                            <th class="px-3 py-3">{{ $t('shards.table.servers') }}</th>
                            <th class="px-3 py-3">{{ $t('shards.table.players') }}</th>
                            <th class="px-3 py-3">{{ $t('shards.table.ping') }}</th>
                            <th class="px-3 py-3">{{ $t('shards.table.memory') }}</th>
                            <th class="px-3 py-3">{{ $t('shards.table.cpu') }}</th>
                            <th class="hidden px-3 py-3 xl:table-cell">{{ $t('shards.table.loop') }}</th>
                            <th class="px-3 py-3">{{ $t('common.uptime') }}</th>
                            <th class="sticky right-0 bg-panel px-3 py-3 text-right">{{ $t('shards.table.actions') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="shard in shardsStore.items" :key="shard.id" class="border-b border-line/60 last:border-b-0">
                            <td class="px-3 py-3 font-mono font-semibold text-snow">
                                <span class="inline-flex items-center gap-2">
                                    {{ shard.id }}
                                    <span class="inline-block size-3.5">
                                        <span
                                            v-if="isOperating(shard)"
                                            class="block size-full animate-spin rounded-full border-2 border-line border-t-blurple"
                                        />
                                    </span>
                                </span>
                            </td>
                            <td class="px-3 py-3">
                                <ShardStatusBadge :status="shard.status" :unresponsive="shard.unresponsive" />
                            </td>
                            <td class="px-3 py-3 text-snow">{{ shard.stats?.guilds ?? '-' }}</td>
                            <td class="px-3 py-3 text-snow">{{ playersText(shard) }}</td>
                            <td class="px-3 py-3 text-snow">{{ pingText(shard) }}</td>
                            <td class="px-3 py-3 text-snow">{{ running(shard) && shard.stats ? formatMegabytes(shard.stats.memory.rss) : '-' }}</td>
                            <td class="px-3 py-3 text-snow">{{ running(shard) && shard.stats ? `${shard.stats.cpuPercent.toFixed(1)}%` : '-' }}</td>
                            <td class="hidden px-3 py-3 xl:table-cell" :class="slowLoop(shard) ? 'text-warning' : 'text-snow'">
                                {{ running(shard) && shard.stats ? `${shard.stats.eventLoop.p99Ms.toFixed(1)} ms` : '-' }}
                            </td>
                            <td class="px-3 py-3 text-snow">
                                {{ running(shard) && shard.startedAt ? formatDuration(Date.now() - Date.parse(shard.startedAt)) : '-' }}
                            </td>
                            <td class="sticky right-0 bg-panel px-3 py-3">
                                <div class="flex items-center justify-end gap-2">
                                    <IconButton
                                        :icon="running(shard) ? 'lucide:rotate-cw' : 'lucide:play'"
                                        :label="running(shard) ? $t('shards.restart') : $t('shards.start')"
                                        :disabled="shardsStore.busy"
                                        @click="restartOne(shard)"
                                    />
                                    <IconButton
                                        v-if="canStop(shard)"
                                        icon="lucide:square"
                                        tone="danger"
                                        :label="$t('shards.stop')"
                                        :disabled="shardsStore.busy"
                                        @click="stopOne(shard)"
                                    />
                                    <!-- Keeps the details link in the same place on a shard that cannot be stopped -->
                                    <span v-else class="size-9" aria-hidden="true" />
                                    <IconButton
                                        icon="lucide:chevron-right"
                                        :label="$t('shards.details')"
                                        :to="`/shards/${shard.id}`"
                                    />
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { ShardInfo } from '~/composables/useApi';

const shardsStore = useShardsStore();
const { t } = useI18n();
const { actionError, restartOne, stopOne, restartAll } = useShardActions();
const { countdown } = useAutoRefresh(5_000, shardsStore.fetch);

const running = isShardRunning;
const canStop = canStopShard;

/** The shard the running operation is working on */
function isOperating(shard: ShardInfo): boolean {
    const operation = shardsStore.operation;
    return operation?.state === 'running' && operation.current === shard.id;
}

function slowLoop(shard: ShardInfo): boolean {
    return running(shard) && (shard.stats?.eventLoop.p99Ms ?? 0) > 100;
}

function pingText(shard: ShardInfo): string {
    const ping = running(shard) ? (shard.stats?.ping ?? -1) : -1;
    return ping >= 0 ? `${ping} ms` : '-';
}

function playersText(shard: ShardInfo): string {
    if (!running(shard) || !shard.stats) return '-';
    return `${shard.stats.players.playing} / ${shard.stats.players.total}`;
}

const stats = computed(() => {
    const live = shardsStore.items.filter(running);
    const players = live.reduce((sum, shard) => sum + (shard.stats?.players.total ?? 0), 0);
    const playing = live.reduce((sum, shard) => sum + (shard.stats?.players.playing ?? 0), 0);
    const servers = shardsStore.items.reduce((sum, shard) => sum + (shard.stats?.guilds ?? 0), 0);
    const pings = live.map((shard) => shard.stats?.ping ?? -1).filter((ping) => ping >= 0);

    return [
        { label: t('shards.summary.ready'), value: `${shardsStore.readyCount} / ${shardsStore.items.length}` },
        { label: t('shards.summary.servers'), value: servers },
        { label: t('shards.summary.players'), value: `${playing} / ${players}` },
        { label: t('shards.summary.highestPing'), value: pings.length > 0 ? `${Math.max(...pings)} ms` : '-' },
    ];
});
</script>
