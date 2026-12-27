<template>
    <AppPage :title="$t('common.servers')" :description="$t('servers.desc')">
        <template #meta>
            <span class="text-sm text-muted">{{ $t('common.total', { count: serversStore.pagination.totalItems }) }}</span>
        </template>

        <form class="mb-4 flex flex-wrap items-center gap-3" @submit.prevent="applyFilters">
            <input
                v-model="guildIdInput"
                class="field w-72 max-sm:w-full"
                inputmode="numeric"
                type="search"
                :aria-label="$t('servers.guildId')"
                :placeholder="$t('servers.idPlaceholder')"
                @search="applyFilters"
            />
            <FilterSelect
                :model-value="shardIdInput"
                class="min-w-40"
                :label="$t('servers.shardFilter')"
                :options="shardOptions"
                @update:model-value="selectShard"
            />
            <div class="flex h-10 rounded-lg bg-deep p-1" role="group" :aria-label="$t('common.status')">
                <button
                    v-for="option in stateOptions"
                    :key="option.label"
                    type="button"
                    class="cursor-pointer whitespace-nowrap rounded-md px-4 text-sm font-medium"
                    :class="serversStore.playingFilter === option.playing ? 'bg-selected text-header' : 'text-sub hover:text-header'"
                    :aria-pressed="serversStore.playingFilter === option.playing"
                    @click="load(option.playing)"
                >
                    {{ option.label }}
                </button>
            </div>
            <IconButton icon="lucide:filter-x" :label="$t('logs.clear')" :disabled="!filtering" @click="clearFilters" />
        </form>

        <p v-if="serversStore.offlineShardIds.length > 0" class="notice notice-warning mb-4">
            {{ $t('servers.offlineShards', { shards: serversStore.offlineShardIds.join(', ') }) }}
        </p>
        <p v-if="serversStore.error" class="notice notice-danger mb-4">{{ $t('common.failedToLoad') }}</p>

        <div>
            <div v-if="serversStore.loading" class="flex justify-center py-12"><span class="spinner" /></div>

            <p v-else-if="serversStore.items.length === 0" class="py-12 text-center text-muted">{{ $t('servers.emptyServers') }}</p>

            <div v-else class="card !p-3">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th class="w-full md:w-2/5">{{ $t('common.server') }}</th>
                            <th class="max-md:hidden">{{ $t('servers.guildId') }}</th>
                            <th class="num max-sm:hidden">{{ $t('servers.members') }}</th>
                            <th class="num max-sm:hidden">{{ $t('shards.table.shard') }}</th>
                            <th>{{ $t('common.status') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="server in serversStore.items"
                            :key="server.id"
                            class="clickable"
                            @click="navigateTo(`/servers/${server.id}`)"
                        >
                            <td class="max-w-0">
                                <NuxtLink :to="`/servers/${server.id}`" class="flex items-center gap-3 text-header" @click.stop>
                                    <img v-if="server.iconUrl" :src="server.iconUrl" alt="" class="size-10 shrink-0 rounded-full object-cover" />
                                    <span v-else class="flex size-10 shrink-0 items-center justify-center rounded-full bg-blurple text-base font-bold text-white">
                                        {{ server.name.charAt(0).toUpperCase() }}
                                    </span>
                                    <span class="truncate text-[15px] font-semibold">{{ server.name }}</span>
                                </NuxtLink>
                            </td>
                            <td class="max-md:hidden"><CopyId :id="server.id" /></td>
                            <td class="num max-sm:hidden">{{ server.memberCount ?? 0 }}</td>
                            <td class="num max-sm:hidden">{{ server.shardId }}</td>
                            <td class="whitespace-nowrap">
                                <StatusDot
                                    :tone="server.isPlaying ? 'online' : 'offline'"
                                    :label="server.isPlaying ? $t('servers.playing') : $t('servers.idle')"
                                />
                            </td>
                        </tr>
                    </tbody>
                </table>

                <PaginationControls
                    :page="serversStore.page"
                    :total-pages="serversStore.pagination.totalPages"
                    :disabled="serversStore.loading"
                    @change="changePage"
                />
            </div>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const route = useRoute();
const serversStore = useServersStore();
const shardsStore = useShardsStore();
const { t } = useI18n();

const guildIdInput = ref(serversStore.guildIdFilter);
const shardIdInput = ref(serversStore.shardIdFilter === undefined ? '' : String(serversStore.shardIdFilter));

const shardOptions = computed(() => [
    { value: '', label: t('servers.allShards') },
    ...shardsStore.items.map((shard) => ({ value: String(shard.id), label: t('servers.shardId', { id: shard.id }) })),
]);

const stateOptions = computed(() => [
    { playing: undefined, label: t('servers.allStates') },
    { playing: true, label: t('servers.playingOnly') },
]);

const filtering = computed(
    () => Boolean(guildIdInput.value || shardIdInput.value) || serversStore.playingFilter !== undefined,
);

onMounted(() => {
    // The shard picker needs the list of shards
    void shardsStore.fetch();

    // A link from a shard page brings its shard along
    const linked = route.query.shardId;
    if (typeof linked === 'string' && /^\d+$/.test(linked)) {
        shardIdInput.value = linked;
        serversStore.setFilters({ guildId: '', playing: undefined, shardId: Number(linked) });
        guildIdInput.value = '';
        void serversStore.fetch();
    } else if (serversStore.isStale) {
        void serversStore.fetch();
    }
});

/** Reads the list with what the filter bar shows */
async function applyFilters(): Promise<void> {
    await load(serversStore.playingFilter);
}

async function selectShard(shardId: string): Promise<void> {
    shardIdInput.value = shardId;
    await load(serversStore.playingFilter);
}

async function load(playing: boolean | undefined): Promise<void> {
    serversStore.setFilters({
        guildId: guildIdInput.value.trim(),
        playing,
        shardId: shardIdInput.value === '' ? undefined : Number(shardIdInput.value),
    });
    await serversStore.fetch();
}

async function clearFilters(): Promise<void> {
    guildIdInput.value = '';
    shardIdInput.value = '';
    serversStore.setFilters({ guildId: '', playing: undefined, shardId: undefined });
    await serversStore.fetch();
}

async function changePage(nextPage: number): Promise<void> {
    serversStore.setPage(nextPage);
    await serversStore.fetch();
}
</script>
