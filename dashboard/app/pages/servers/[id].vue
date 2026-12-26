<template>
    <AppPage :title="server?.guild.name ?? guildId" back-to="/servers" :back-label="$t('servers.details.backToServers')">
        <template v-if="server" #meta>
            <StatusDot :tone="playbackTone" :label="playbackLabel" />
        </template>
        <template v-if="server" #actions>
            <LiveStatus :updated-at="updatedAt" :failed="stale" />
            <button type="button" class="btn btn-danger" @click="handleLeave">{{ $t('servers.details.leaveServer') }}</button>
        </template>

        <div v-if="loading" class="flex justify-center py-12"><span class="spinner" /></div>

        <!-- Error / not found -->
        <div v-else-if="!server" class="py-12 text-center">
            <h2 class="mb-1 text-base font-bold text-header">
                {{ isNotFound ? $t('servers.details.notFoundTitle') : $t('servers.details.loadFailedTitle') }}
            </h2>
            <p class="text-muted">{{ isNotFound ? $t('servers.details.notFoundDesc', { id: guildId }) : loadError }}</p>
            <NuxtLink v-if="isNotFound" to="/servers" class="btn btn-primary mt-4">{{ $t('servers.details.backToServers') }}</NuxtLink>
        </div>

        <div v-else class="flex flex-col gap-6">
            <div class="flex items-center gap-4">
                <img v-if="server.guild.iconUrl" :src="server.guild.iconUrl" alt="" class="size-16 shrink-0 rounded-full object-cover" />
                <span v-else class="flex size-16 shrink-0 items-center justify-center rounded-full bg-blurple text-2xl font-bold text-white">
                    {{ server.guild.name.charAt(0).toUpperCase() }}
                </span>
                <div class="min-w-0">
                    <CopyId :id="server.guild.id" />
                    <p class="text-sm text-sub">
                        {{ $t('servers.memberCount', { count: server.guild.memberCount ?? 0 }) }} ·
                        {{ $t('servers.shardId', { id: server.guild.shardId }) }}
                    </p>
                </div>
            </div>

            <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <PageSection :title="$t('servers.details.playback')">
                    <div v-if="server.playback.active && server.playback.currentTrack" class="flex gap-4">
                        <img v-if="thumbnailUrl" :src="thumbnailUrl" alt="" class="size-20 shrink-0 rounded-lg object-cover" />
                        <div class="min-w-0 flex-1">
                            <a
                                :href="server.playback.currentTrack.url"
                                target="_blank"
                                rel="noopener noreferrer"
                                class="link line-clamp-2 text-base font-semibold"
                                :title="server.playback.currentTrack.title"
                            >
                                {{ server.playback.currentTrack.title }}
                            </a>
                            <p class="truncate text-sm text-sub">{{ server.playback.currentTrack.author }}</p>
                            <p class="mt-2 text-[13px] tabular-nums text-muted">{{ trackDetails }}</p>
                        </div>
                    </div>
                    <p v-else class="text-sm text-muted">{{ $t('servers.details.emptyPlayback') }}</p>
                </PageSection>

                <PageSection :title="$t('servers.details.voiceChannel')">
                    <template v-if="server.voiceChannel" #meta>
                        <span class="truncate font-normal text-muted">
                            {{ server.voiceChannel.name }} · {{ $t('servers.details.connected', { count: server.voiceChannel.memberCount }) }}
                        </span>
                    </template>
                    <ul v-if="server.voiceChannel">
                        <li v-for="member in server.voiceChannel.members" :key="member.id" class="flex items-center gap-3 py-2">
                            <img :src="member.avatarUrl" alt="" class="size-9 shrink-0 rounded-full object-cover" />
                            <div class="min-w-0 flex-1">
                                <p class="flex items-center gap-2">
                                    <span class="truncate text-sm font-medium text-header">{{ member.displayName }}</span>
                                    <span v-if="member.isBot" class="shrink-0 rounded-sm bg-blurple px-1 text-xs font-semibold text-white">BOT</span>
                                </p>
                                <p class="truncate text-xs text-muted">{{ member.username }}</p>
                            </div>
                            <!-- Deafened implies muted: only one of the two is shown -->
                            <span v-if="member.isDeafened" v-tooltip="$t('servers.details.deafened')" class="text-danger-text" role="img">
                                <IconsDiscordDeafened class="size-5" />
                            </span>
                            <span v-else-if="member.isMuted" v-tooltip="$t('servers.details.muted')" class="text-danger-text" role="img">
                                <IconsDiscordMuted class="size-5" />
                            </span>
                            <span v-if="member.isStreaming" v-tooltip="$t('servers.details.streaming')" class="flex text-sub" role="img">
                                <Icon name="lucide:cast" class="size-5" />
                            </span>
                            <span v-if="member.hasVideo" v-tooltip="$t('servers.details.video')" class="flex text-sub" role="img">
                                <Icon name="lucide:video" class="size-5" />
                            </span>
                        </li>
                    </ul>
                    <p v-else class="text-sm text-muted">{{ $t('servers.details.emptyVoice') }}</p>
                </PageSection>

                <PageSection :title="$t('servers.details.snapshot')">
                    <KeyValueList :rows="guildRows" />
                </PageSection>

                <PageSection :title="$t('servers.details.countsAndChannels')">
                    <div class="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
                        <StatFigure v-for="count in countFigures" :key="count.label" :label="count.label" :value="count.value" />
                    </div>
                    <KeyValueList :rows="channelRows" />
                </PageSection>

                <PageSection class="lg:col-span-2" :title="$t('servers.details.capabilities')">
                    <ul class="grid grid-cols-1 gap-x-10 gap-y-3 text-sm sm:grid-cols-2">
                        <li v-for="cap in capabilities" :key="cap.label" class="flex items-center justify-between gap-3">
                            <span class="text-sub">{{ cap.label }}</span>
                            <StatusDot
                                :tone="cap.value ? 'online' : 'danger'"
                                :label="cap.value ? $t('servers.details.available') : $t('servers.details.unavailable')"
                            />
                        </li>
                    </ul>
                    <p class="mt-3 text-[13px] text-muted">{{ $t('servers.details.capabilitiesDesc') }}</p>
                </PageSection>
            </div>
        </div>
    </AppPage>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ApiError } from '~/composables/useApi';
import { useConfirm } from '~/composables/useConfirm';

import type { ChannelReference, ServerDetail, ServerTrack } from '~/composables/useApi';
import type { StatusTone } from '~/types/StatusDot.types';

const route = useRoute();
const router = useRouter();
const api = useApi();
const { confirm } = useConfirm();
const toast = useToast();
const { t } = useI18n();

const server = ref<ServerDetail | null>(null);
const thumbnailUrl = ref('');
const loading = ref(true);
const stale = ref(false);
const loadError = ref('');
const isNotFound = ref(false);

const guildId = computed(() => {
    const id = Array.isArray(route.params.id) ? route.params.id[0] : route.params.id;
    return id ?? '';
});

const playbackLabel = computed(() => {
    const status = server.value?.playback.status ?? 'idle';
    if (status === 'playing') return t('servers.playing');
    if (status === 'paused') return t('servers.paused');
    return t('servers.idle');
});

const playbackTone = computed<StatusTone>(() => {
    const status = server.value?.playback.status;
    if (status === 'playing') return 'online';
    return status === 'paused' ? 'warning' : 'offline';
});

/** Source, length, volume and repeat mode on one line */
const trackDetails = computed(() => {
    const playback = server.value?.playback;
    const track = playback?.currentTrack;
    if (!playback || !track) return '';

    return [
        track.sourceName,
        track.isStream ? t('servers.details.live') : formatLength(track.durationMs),
        `${t('servers.details.volume')} ${playback.volume.current ?? '-'} / ${playback.volume.max}`,
        `${t('servers.details.repeat')}: ${t(`servers.details.repeatModes.${playback.repeatMode}`)}`,
    ].join(' · ');
});

const guildRows = computed(() => {
    if (!server.value) return [];
    const { guild, botMember } = server.value;

    return [
        { label: t('servers.details.createdAt'), value: formatISODateTime(guild.createdAt) },
        { label: t('servers.details.joinedAt'), value: formatISODateTime(botMember.joinedAt) },
        { label: t('servers.details.botNickname'), value: botMember.nickname ?? '-' },
        { label: t('servers.details.owner'), value: guild.ownerId, mono: true },
        { label: t('servers.details.preferredLocale'), value: guild.preferredLocale },
        { label: t('servers.details.features'), value: guild.features.join(', ') || '-' },
    ];
});

const countFigures = computed(() => {
    if (!server.value) return [];
    const { counts } = server.value.guild;

    return [
        { label: t('servers.details.channels'), value: counts.channels },
        { label: t('servers.details.text'), value: counts.textChannels },
        { label: t('servers.details.voice'), value: counts.voiceChannels },
        { label: t('servers.details.roles'), value: counts.roles },
    ];
});

const channelRows = computed(() => {
    if (!server.value) return [];
    const { channels } = server.value.guild;

    return [
        { label: t('servers.details.systemChannel'), value: channelLabel(channels.system) },
        { label: t('servers.details.rulesChannel'), value: channelLabel(channels.rules) },
        { label: t('servers.details.updatesChannel'), value: channelLabel(channels.publicUpdates) },
        { label: t('servers.details.afkChannel'), value: channelLabel(channels.afk) },
    ];
});

const capabilities = computed(() => {
    if (!server.value) return [];
    return [
        { label: t('servers.details.voiceStateSnapshot'), value: server.value.capabilities.voiceMemberSnapshot },
        { label: t('servers.details.messageContent'), value: server.value.capabilities.messageContent },
    ];
});

// Skip refresh once the guild is confirmed not found — no need to keep retrying.
const { updatedAt } = useAutoRefresh(10_000, () => (isNotFound.value ? undefined : fetchServer(false)), {
    immediate: false,
});

onMounted(() => fetchServer(true));

async function fetchServer(showLoader: boolean): Promise<void> {
    if (showLoader || !server.value) {
        loading.value = true;
    }

    try {
        const detail = await api.getServer(guildId.value);
        server.value = detail;
        thumbnailUrl.value = await resolveThumbnail(detail.playback.currentTrack);
        stale.value = false;
        loadError.value = '';
        isNotFound.value = false;
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
            server.value = null;
            thumbnailUrl.value = '';
            isNotFound.value = true;
            loadError.value = '';
            return;
        }
        stale.value = true;
        if (!server.value || showLoader) {
            server.value = null;
            thumbnailUrl.value = '';
            const shardOffline = error instanceof ApiError && error.code === 'SHARD_OFFLINE';
            loadError.value = t(shardOffline ? 'servers.details.shardOfflineDesc' : 'servers.details.loadFailedDesc');
        }
    } finally {
        loading.value = false;
    }
}

async function resolveThumbnail(track: ServerTrack | null): Promise<string> {
    if (!track || track.sourceName !== 'youtube') return '';

    try {
        return (await api.getThumbnailUrl('youtube', track.identifier)).url;
    } catch {
        return '';
    }
}

async function handleLeave(): Promise<void> {
    const confirmed = await confirm({
        title: t('servers.details.leaveServer'),
        message: t('servers.details.leaveConfirm', { name: server.value?.guild.name }),
        confirmLabel: t('servers.details.leaveServer'),
        cancelLabel: t('common.cancel'),
    });

    if (!confirmed) return;

    try {
        const name = server.value?.guild.name;
        await api.deleteServer(guildId.value);
        toast.success(t('servers.details.leftServer', { name }));
        await router.push('/servers');
    } catch {
        toast.danger(t('servers.details.leaveFailedDesc'));
    }
}

function channelLabel(channel: ChannelReference | null): string {
    return channel ? channel.name : t('servers.details.notConfigured');
}

/** A track length as "3:05" or "1:02:03" */
function formatLength(durationMs: number): string {
    const total = Math.max(Math.floor(durationMs / 1000), 0);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = String(total % 60).padStart(2, '0');

    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}
</script>
