<template>
    <div ref="root" class="relative">
        <button
            ref="trigger"
            type="button"
            role="combobox"
            class="field flex w-full cursor-pointer items-center gap-2 pr-2.5 text-left"
            aria-haspopup="listbox"
            :aria-label="label"
            :aria-expanded="open"
            :aria-controls="listId"
            :aria-activedescendant="open ? `${listId}-${active}` : undefined"
            @click="open ? close() : show()"
            @keydown="onKeydown"
            @keyup.space.prevent
            @blur="close"
        >
            <!-- Every label takes the same cell: the widest one sets the width, so choosing never moves the bar -->
            <span class="grid min-w-0 flex-1">
                <span
                    v-for="option in options"
                    :key="option.value"
                    class="invisible col-start-1 row-start-1 truncate"
                    aria-hidden="true"
                >
                    {{ option.label }}
                </span>
                <span class="col-start-1 row-start-1 truncate">{{ selectedLabel }}</span>
            </span>
            <Icon
                name="lucide:chevron-down"
                class="size-4 shrink-0 text-muted transition-transform"
                :class="{ 'rotate-180': open }"
            />
        </button>

        <!-- The focus stays on the button while the list is used, so a press on the list must not take it -->
        <ul
            v-show="open"
            :id="listId"
            ref="list"
            role="listbox"
            :aria-label="label"
            class="absolute z-50 max-h-80 w-max min-w-full max-w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-line bg-float p-1.5 shadow-xl"
            :class="[openUp ? 'bottom-full mb-1' : 'top-full mt-1', alignRight ? 'right-0' : 'left-0']"
            @mousedown.prevent
        >
            <li
                v-for="(option, index) in options"
                :id="`${listId}-${index}`"
                :key="option.value"
                role="option"
                :aria-selected="option.value === model"
                class="flex min-h-9 cursor-pointer items-center gap-4 rounded px-2.5 font-medium pointer-coarse:min-h-10"
                :class="index === active ? 'bg-selected text-header' : 'text-sub'"
                @mousemove="active = index"
                @click="select(index)"
            >
                <span class="flex-1 truncate">{{ option.label }}</span>
                <Icon name="lucide:check" class="size-4 shrink-0 text-link" :class="{ invisible: option.value !== model }" />
            </li>
        </ul>
    </div>
</template>

<script setup lang="ts">
/**
 * A dropdown, drawn by the dashboard instead of the operating system. It follows the ARIA select-only combobox:
 * arrows, Home, End and typing move through the list, Enter or Space choose, Escape closes.
 */
const props = defineProps<{
    label: string;
    options: { value: string; label: string }[];
}>();

const model = defineModel<string>({ required: true });

/** How long typed characters are read as one word */
const TYPING_PAUSE = 500;

const listId = useId();
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const list = ref<HTMLUListElement | null>(null);
const open = ref(false);
const active = ref(0);
const openUp = ref(false);
const alignRight = ref(false);

let typed = '';
let typingTimer: ReturnType<typeof setTimeout> | undefined;

const selectedLabel = computed(() => props.options.find((option) => option.value === model.value)?.label ?? '');

/** Opens the list below the button, or wherever the window has room for it */
async function show(index = Math.max(props.options.findIndex((option) => option.value === model.value), 0)) {
    // Safari does not focus a button that is clicked
    trigger.value?.focus();
    openUp.value = false;
    alignRight.value = false;
    active.value = index;
    open.value = true;
    await nextTick();

    if (!trigger.value || !list.value) return;
    const button = trigger.value.getBoundingClientRect();
    const menu = list.value.getBoundingClientRect();
    openUp.value = menu.bottom > window.innerHeight && button.top > window.innerHeight - button.bottom;
    alignRight.value = menu.right > window.innerWidth;

    // Only once it is in place, or scrolling to the option would scroll the page under it
    await nextTick();
    revealActive();
}

function close() {
    open.value = false;
}

function select(index: number) {
    const option = props.options[index];
    close();
    if (option) model.value = option.value;
}

function revealActive() {
    list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' });
}

function moveTo(index: number) {
    active.value = Math.min(Math.max(index, 0), props.options.length - 1);
    revealActive();
}

/** Moves to the first option that starts with what was typed */
function search(character: string) {
    clearTimeout(typingTimer);
    typed += character.toLowerCase();
    typingTimer = setTimeout(() => (typed = ''), TYPING_PAUSE);

    const index = props.options.findIndex((option) => option.label.toLowerCase().startsWith(typed));
    if (index >= 0) moveTo(index);
}

function onKeydown(event: KeyboardEvent) {
    const { key } = event;
    if (key === 'Tab') return close();
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (key === 'Escape') {
        if (!open.value) return;
        // The menu of a narrow screen closes on Escape too: only the list must
        event.stopPropagation();
        event.preventDefault();
        return close();
    }

    const last = props.options.length - 1;
    const isTyping = key.length === 1 && (key !== ' ' || typed !== '');

    if (!isTyping && !['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    event.preventDefault();

    if (isTyping) {
        if (!open.value) show();
        search(key);
    } else if (!open.value) {
        if (key === 'Home') show(0);
        else if (key === 'End') show(last);
        else show();
    } else if (key === 'Enter' || key === ' ') {
        select(active.value);
    } else {
        moveTo({ ArrowDown: active.value + 1, ArrowUp: active.value - 1, Home: 0 }[key] ?? last);
    }
}

// A tap on something that cannot be focused does not blur the button everywhere
function closeOnOutsidePress(event: PointerEvent) {
    if (!root.value?.contains(event.target as Node)) close();
}

watch(open, (isOpen) => {
    if (isOpen) document.addEventListener('pointerdown', closeOnOutsidePress);
    else document.removeEventListener('pointerdown', closeOnOutsidePress);
});

onUnmounted(() => {
    clearTimeout(typingTimer);
    document.removeEventListener('pointerdown', closeOnOutsidePress);
});
</script>
