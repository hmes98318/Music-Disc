<template>
    <!-- h-dvh + overflow-hidden creates an app-shell: viewport is fixed, each page controls its own scrolling -->
    <div class="flex h-dvh overflow-hidden bg-bg">
        <!-- Behind the menu of a narrow screen, a tap on it closes the menu -->
        <div v-if="menuOpen" class="fixed inset-0 z-30 bg-black/60 md:hidden" @click="menuOpen = false" />

        <!-- Sidebar: always there on a wide screen, slides in over the page on a narrow one -->
        <nav
            ref="sidebar"
            class="flex h-dvh w-[240px] min-w-[240px] flex-col overflow-y-auto bg-surface max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:transition-all max-md:duration-200"
            :class="{ 'max-md:invisible max-md:-translate-x-full': !menuOpen }"
        >
            <div class="mb-2 flex shrink-0 items-center gap-3 px-6 py-5">
                <img src="/imgs/logo/logo2.svg" alt="" class="size-9 rounded-lg" />
                <span class="text-lg font-bold text-header">Music Disc</span>
            </div>

            <ul class="flex flex-1 flex-col gap-1 px-3 py-1">
                <li v-for="link in links" :key="link.to">
                    <NuxtLink
                        :to="link.to"
                        class="flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium"
                        :class="isActive(link.to) ? 'bg-selected text-header' : 'text-sub hover:bg-hover hover:text-header'"
                        :aria-current="isActive(link.to) ? 'page' : undefined"
                    >
                        <Icon :name="link.icon" class="size-[18px] shrink-0" />
                        {{ $t(link.label) }}
                    </NuxtLink>
                </li>
            </ul>

            <div class="flex shrink-0 flex-col gap-3 border-t border-line p-4">
                <FilterSelect v-model="currentLocale" :label="$t('common.language')" :options="localeOptions" />
                <button type="button" class="btn btn-secondary w-full" :disabled="loggingOut" @click="handleLogout">
                    {{ $t('common.logout') }}
                </button>
            </div>
        </nav>

        <div class="flex min-w-0 flex-1 flex-col">
            <header class="flex h-14 shrink-0 items-center gap-3 bg-surface px-3 md:hidden">
                <IconButton icon="lucide:menu" :label="$t('common.menu')" @click="menuOpen = true" />
                <span class="text-base font-bold text-header">Music Disc</span>
            </header>

            <main class="min-h-0 flex-1 overflow-hidden">
                <slot />
            </main>
        </div>

        <!-- Global confirmation / alert dialog -->
        <ConfirmModal />
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const links = [
    { to: '/', icon: 'lucide:layout-dashboard', label: 'common.dashboard' },
    { to: '/servers', icon: 'lucide:server', label: 'common.servers' },
    { to: '/shards', icon: 'lucide:layers', label: 'common.shards' },
    { to: '/nodes', icon: 'lucide:activity', label: 'common.nodes' },
    { to: '/localnode', icon: 'lucide:cpu', label: 'common.localNode' },
    { to: '/logs', icon: 'lucide:file-text', label: 'common.logs' },
    { to: '/maintenance', icon: 'lucide:wrench', label: 'common.maintenance' },
];

const api = useApi();
const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const botStore = useBotStore();
const { locale, locales, setLocale } = useI18n();

const loggingOut = ref(false);
const menuOpen = ref(false);
const toast = useToast();
useShardOperationToast();
const sidebar = ref<HTMLElement | null>(null);

/** A detail page belongs to the entry of its list */
function isActive(to: string): boolean {
    return to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(`${to}/`);
}

// Picking a page closes the menu of a narrow screen
watch(() => route.fullPath, () => {
    menuOpen.value = false;
});

// The menu takes the focus when it opens and gives it back when it closes
let openedFrom: HTMLElement | null = null;
watch(menuOpen, async (open) => {
    if (open) {
        openedFrom = document.activeElement as HTMLElement | null;
        // Focus only works once the menu is visible
        setTimeout(() => sidebar.value?.querySelector('a')?.focus(), 50);
    } else {
        openedFrom?.focus();
    }
});

function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') menuOpen.value = false;
}

onMounted(() => window.addEventListener('keydown', closeOnEscape));
onUnmounted(() => window.removeEventListener('keydown', closeOnEscape));

const localeOptions = computed(() => locales.value.map((loc) => ({ value: loc.code, label: loc.name ?? loc.code })));

const currentLocale = computed({
    get: () => locale.value as string,
    set: (val) => {
        setLocale(val as typeof locale.value);
    }
});

// Synchronize defaultLocale
watch(() => botStore.summary?.i18n?.defaultLocale, (newDefault) => {
    if (newDefault) {
        const i18nCookie = useCookie('i18n_redirected');
        if (!i18nCookie.value) {
            setLocale(newDefault as typeof locale.value);
        }
    }
}, { immediate: true });

async function handleLogout() {
    loggingOut.value = true;
    try {
        await api.deleteSession();
    } catch (_) {
        // Ignore errors — redirect regardless
    } finally {
        loggingOut.value = false;
    }
    authStore.setAuthenticated(false);
    toast.clear();
    router.push('/login');
}
</script>
