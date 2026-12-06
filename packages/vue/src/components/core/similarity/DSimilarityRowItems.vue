<script setup lang="ts">
import { VCIcon } from '@vuecs/icon';
import { marker, toneClass, toneIcon } from './utils';
import type { RowItems } from '@dnpm-dip/http-kit';
import {
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    watch,
} from 'vue';

const props = defineProps<{ items : RowItems[], rowItems? : RowItems | null }>();
const collections = computed(() => props.items.flatMap((items) => [
    items === props.rowItems ? items.notes.map((n) => ({
        tone: n.tone,
        text: n.text,
        note: true,
    })) : [],
    items.matches.map((m) => ({
        tone: m.tone,
        text: `${m.display ?? '–'}${m.relation ? ` · ${m.relation}` : ''}`,
    })),
    items.facts.map((f) => ({
        tone: 'NONE',
        text: `${f.label}: ${f.query ?? '–'} / ${f.candidate ?? '–'}`,
    })),
    items === props.rowItems ? [] : items.notes.map((n) => ({
        tone: n.tone,
        text: n.text,
    })),
]));
const container = ref<HTMLElement>();
const visibleCount = ref(Infinity);
const counterMeasure = ref<HTMLElement>();
let observer : ResizeObserver | undefined;
// Fit chips in the available width, reserving room for +N and a readable final chip.
function measure() {
    if (!container.value?.clientWidth) {
        return;
    }

    const chips = [...container.value.querySelectorAll<HTMLElement>('[data-chip]')];
    const available = container.value.clientWidth;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const widths = chips.map((chip) => {
        const style = getComputedStyle(chip);
        const border = Number.parseFloat(style.borderLeftWidth || '0') + Number.parseFloat(style.borderRightWidth || '0');
        const text = chip.querySelector<HTMLElement>('[data-text]');
        const padding = Number.parseFloat(style.paddingLeft || '0') + Number.parseFloat(style.paddingRight || '0');
        const natural = Math.max(chip.scrollWidth + border, (text?.scrollWidth ?? 0) + padding + border, chip.getBoundingClientRect().width);

        return Math.min(natural, chip.dataset.note === 'true' ? available * 0.6 : Math.min(22 * rem, available));
    });
    const minimumMeasure = document.createElement('span');

    minimumMeasure.className = 'absolute invisible w-max pointer-events-none text-xs font-normal';
    minimumMeasure.setAttribute('aria-hidden', 'true');
    document.body.append(minimumMeasure);

    const entries = collections.value.flat();
    const minimums = chips.map((chip, index) => {
        const style = getComputedStyle(chip);
        const fontSize = Number.parseFloat(style.fontSize) || 12;
        const padding = Number.parseFloat(style.paddingLeft || '0') + Number.parseFloat(style.paddingRight || '0');
        const border = Number.parseFloat(style.borderLeftWidth || '0') + Number.parseFloat(style.borderRightWidth || '0');

        const item = entries[index];

        minimumMeasure.textContent = item ? `${marker(item.tone)}${item.text.slice(0, 4)}…` : '';

        const minimum = minimumMeasure.getBoundingClientRect().width || fontSize * 5;

        const iconWidth = chip.querySelector('svg')?.getBoundingClientRect().width ?? 0;

        return Math.min(widths[index] ?? 0, minimum + padding + border + iconWidth);
    });

    minimumMeasure.remove();

    const reserve = (counterMeasure.value?.getBoundingClientRect().width ?? 0) + 4;
    const totalWidth = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * 4;

    if (totalWidth <= available) {
        visibleCount.value = chips.length;

        return;
    }

    let used = 0;
    let count = 0;

    for (const [index, width] of widths.entries()) {
        const gap = index ? 4 : 0;
        const free = available - used - gap - reserve;

        if (free < (minimums[index] ?? 0)) {
            break;
        }

        count = index + 1;
        used += gap + Math.min(width, free);

        if (width > free) {
            break;
        }
    }

    visibleCount.value = count;
}
onMounted(() => {
    if (typeof ResizeObserver !== 'undefined' && container.value) {
        observer = new ResizeObserver(measure);
        observer.observe(container.value);
    }

    measure();
});
onUnmounted(() => observer?.disconnect());
watch(collections, async () => {
    await nextTick();
    measure();
});

function hiddenInRow(collection : number, index : number) {
    return collections.value.slice(0, collection).reduce((sum, entries) => sum + entries.length, 0) + index >= visibleCount.value;
}

</script>
<template>
    <div
        ref="container"
        :title="collections.flat().map(item => `${marker(item.tone)}${item.text}`).join(' · ')"
        class="row-items relative flex min-h-5 items-baseline gap-1 overflow-hidden text-xs whitespace-nowrap"
    >
        <template
            v-for="(items, collection) in collections"
            :key="collection"
        >
            <span
                v-for="(item, index) in items"
                :key="index"
                class="row-chip inline-flex items-center min-w-0 truncate text-xs"
                :class="[item.tone === 'NONE' ? 'text-fg' : toneClass(item.tone),
                         'note' in item ? 'max-w-[60%]' : 'max-w-[min(22rem,100%)] rounded-full border border-border px-1',
                         { 'absolute invisible pointer-events-none': hiddenInRow(collection, index),
                           'shrink-0': collections.slice(0, collection).flat().length + index < visibleCount - 1 }]"
                :data-note="'note' in item"
                data-chip
                :aria-hidden="hiddenInRow(collection, index) ? true : undefined"
                :data-tone="item.tone"
                :title="`${marker(item.tone)}${item.text}`"
            >
                <VCIcon
                    v-if="toneIcon(item.tone)"
                    :name="toneIcon(item.tone)!"
                    :class="{ 'text-warning-700 dark:text-warning-300': item.tone === 'WARN' }"
                    aria-hidden="true"
                />
                <span
                    data-text
                    :title="`${marker(item.tone)}${item.text}`"
                    class="min-w-0 truncate"
                >{{ marker(item.tone) }}{{ item.text }}</span>
            </span>
        </template>
        <template
            v-for="(items, collection) in collections"
            :key="`overflow-${collection}`"
        >
            <span
                v-for="(item, index) in items.filter((_, index) => hiddenInRow(collection, index))"
                :key="index"
                class="sr-only"
            >
                <VCIcon
                    v-if="toneIcon(item.tone)"
                    :name="toneIcon(item.tone)!"
                    :class="{ 'text-warning-700 dark:text-warning-300': item.tone === 'WARN' }"
                    aria-hidden="true"
                />
                {{ marker(item.tone) }}{{ item.text }}
            </span>
        </template>
        <span
            ref="counterMeasure"
            class="absolute invisible pointer-events-none font-semibold"
            aria-hidden="true"
        >+{{ Math.max(0, collections.flat().length - 1) }} weitere</span>
        <span
            v-if="collections.flat().length > visibleCount"
            class="shrink-0 font-semibold"
        >+{{ collections.flat().length - visibleCount }} weitere</span>
    </div>
</template>
