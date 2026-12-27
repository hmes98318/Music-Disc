import type { Directive } from 'vue';

interface TooltipState {
    text: string;
    node: HTMLElement | null;
}

const GAP = 8;
const MARGIN = 8;

const states = new WeakMap<HTMLElement, TooltipState>();

function hide(state: TooltipState): void {
    state.node?.remove();
    state.node = null;
}

function show(element: HTMLElement, state: TooltipState): void {
    hide(state);
    if (!state.text) return;

    const node = document.createElement('div');
    node.className = 'app-tooltip';
    node.setAttribute('role', 'tooltip');
    node.textContent = state.text;
    document.body.appendChild(node);

    // Above the element, or below it when there is no room; kept inside the window sideways
    const anchor = element.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const centered = anchor.left + (anchor.width - box.width) / 2;
    const left = Math.min(Math.max(centered, MARGIN), window.innerWidth - box.width - MARGIN);
    const above = anchor.top - box.height - GAP;

    node.style.left = `${left}px`;
    node.style.top = `${above >= MARGIN ? above : anchor.bottom + GAP}px`;
    state.node = node;
}

/**
 * Shows a short text next to an element that has no text of its own: `v-tooltip="$t('shards.stop')"`.
 * The text is also the element's accessible name.
 */
const tooltip: Directive<HTMLElement, string> = {
    mounted(element, binding) {
        const state: TooltipState = { text: binding.value, node: null };
        states.set(element, state);
        element.setAttribute('aria-label', state.text);

        element.addEventListener('mouseenter', () => show(element, state));
        element.addEventListener('focus', () => {
            if (element.matches(':focus-visible')) show(element, state);
        });
        for (const type of ['mouseleave', 'blur', 'click']) {
            element.addEventListener(type, () => hide(state));
        }
    },

    updated(element, binding) {
        const state = states.get(element);
        if (!state || state.text === binding.value) return;

        state.text = binding.value;
        element.setAttribute('aria-label', state.text);
        if (state.node) show(element, state);
    },

    beforeUnmount(element) {
        const state = states.get(element);
        if (state) hide(state);
        states.delete(element);
    },
};

export default defineNuxtPlugin((nuxtApp) => {
    nuxtApp.vueApp.directive('tooltip', tooltip);
});
