<script setup lang="ts">
import { shortId } from '@dnpm-dip/kit';
import { extend } from '@vuecs/core';
import {
    marker,
    markerSpeech,
    matchText,
    numberText,
    patientHref,
    scoreName,
    similarityFocus,
    toneClass,
} from './utils';
import type { CompactRow, MetricDescriptor } from '@dnpm-dip/http-kit';
import {
    computed,
    nextTick,
    onBeforeUnmount,
    onMounted,
    reactive,
    ref,
    useId,
    watch,
} from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import DSimilarityLabel from './DSimilarityLabel.vue';
import { similarityIcon } from './icons';
import type { SimilarityRowScope } from './types';

defineSlots<{ summary? : (scope : SimilarityRowScope) => unknown }>();

const props = withDefaults(defineProps<{
    descriptor : MetricDescriptor,
    row : CompactRow,
    useCase? : string,
    sortMode? : string,
    headingLevel? : 3 | 4
}>(), { headingLevel: 3 });
const emit = defineEmits<{ compare : [row : CompactRow] }>();
const id = useId();
const reasonOpen = ref(false);
const code = computed(() => shortId(props.row.patientId));
const label = computed(() => props.descriptor.labels.find((l) => l.id === props.row.label));
const reason = computed(() => (props.row.rowItems?.notes ?? []).map((n) => `${marker(n.tone)}${n.text}`).join(' · '));
const modalities = computed(() => props.descriptor.modalities.map((m) => {
    const score = props.row.modalities.find((s) => s.modality === m.id);

    return {
        ...m,
        score,
        weighted: props.descriptor.aggregation.kind !== 'WEIGHTED_SUM' || (score?.w ?? score?.step ?? 0) > 0,
        items: score?.rowItems ?? {
            matches: [],
            facts: [],
            notes: [],
        },
    };
}));
type Modality = typeof modalities.value[number];
const weighted = computed(() => modalities.value.filter((m) => m.weighted && m.score));
const rowFacts = computed(() => [
    ...(props.row.rowItems?.matches ?? []).map((m) => ({
        tone: m.tone,
        text: `${m.display ?? '–'}${m.relation ? ` · ${m.relation}` : ''}`,
    })),
    ...(props.row.rowItems?.facts ?? []).map((f) => ({ tone: 'NONE', text: `${f.label}: ${f.query ?? '–'} / ${f.candidate ?? '–'}` })),
]);
const scoreLabel = computed(() => scoreName(props.descriptor.aggregation.kind));
const scoreTitle = computed(() => `${scoreLabel.value}${props.descriptor.aggregation.kind === 'WEIGHTED_SUM' ? ': gewichtete Summe der Kriterien, 0 bis 1' : ''}; ${
    props.sortMode === 'SCORE' ? 'bestimmt die Reihenfolge' : 'ordnet nur innerhalb einer Stufe'}`);

function glyph(tone : string) {
    return tone === 'EXACT' || tone === 'PARTIAL';
}
function scoreText(score : number) {
    return props.descriptor.modalityScale.kind === 'PERCENTILE' ? `${numberText(score, 1)} %` : numberText(score);
}
function valueText(modality : Modality) {
    let value = 'nicht vergleichbar';

    if (modality.score?.assessable) {
        value = modality.score.s === null ? 'nicht bewertet' : scoreText(modality.score.s);
    }

    return modality.weighted ? value : `${value}, nicht gewichtet`;
}
function hasItems(modality : Modality) {
    return modality.items.matches.length + modality.items.facts.length + modality.items.notes.length > 0 || onlyAncestors(modality);
}
/** A phenotype score above zero without any listed term: the cases share only general ancestor terms. */
function onlyAncestors(modality : Modality) {
    return modality.icon === 'phenotype' && !!modality.score?.assessable && (modality.score.s ?? 0) > 0 &&
        modality.items.matches.length + modality.items.facts.length + modality.items.notes.length === 0;
}

// Each criterion takes one line (from `sm`); what does not fit is counted on a button that reveals it inline.
const lists = new Map<string, HTMLElement>();
const overflow = reactive<Record<string, { hidden : number, cut : boolean }>>({});
const expanded = reactive<Record<string, boolean>>({});
let observer : ResizeObserver | undefined;

function measure(modalityId : string) {
    const list = lists.get(modalityId);

    if (!list || expanded[modalityId]) {
        return;
    }

    const box = list.getBoundingClientRect();
    let hidden = 0;
    let cut = false;

    // Without layout (no height) nothing is known to be hidden.
    if (list.clientHeight > 0) {
        for (const item of Array.from(list.children) as HTMLElement[]) {
            if (!item.hasAttribute('data-item')) {
                continue;
            }

            const rect = item.getBoundingClientRect();

            if (rect.width === 0) {
                continue;
            }

            const clipped = rect.top < box.top + list.clientHeight - 1 && item.scrollWidth > item.clientWidth + 1;

            if (rect.top >= box.top + list.clientHeight - 1) {
                hidden++;
            } else if (clipped) {
                cut = true;
            }

            // An item cut at the line end keeps its ellipsis; its full text becomes the title.
            if (clipped && (!item.title || item.hasAttribute('data-auto-title'))) {
                item.title = item.textContent?.trim() ?? '';
                item.setAttribute('data-auto-title', '');
            } else if (!clipped && item.hasAttribute('data-auto-title')) {
                item.removeAttribute('title');
                item.removeAttribute('data-auto-title');
            }
        }
    }

    const current = overflow[modalityId];

    if (!current || current.hidden !== hidden || current.cut !== cut) {
        overflow[modalityId] = { hidden, cut };
    }
}
function measureAll() {
    for (const modalityId of lists.keys()) {
        measure(modalityId);
    }
}
function listRef(modalityId : string) {
    return (el : unknown) => {
        const previous = lists.get(modalityId);

        if (previous && previous !== el) {
            observer?.unobserve?.(previous);
            lists.delete(modalityId);
        }

        if (!(el instanceof HTMLElement) || previous === el) {
            return;
        }

        lists.set(modalityId, el);
        observer?.observe?.(el);
    };
}
function toggle(modalityId : string) {
    expanded[modalityId] = !expanded[modalityId];

    if (!expanded[modalityId]) {
        void nextTick(() => measure(modalityId));
    }
}
function moreText(modalityId : string) {
    if (expanded[modalityId]) {
        return 'weniger';
    }

    return `+${overflow[modalityId]?.hidden ?? 0} weitere`;
}
function moreSpeech(modality : Modality) {
    return expanded[modality.id] ? ` anzeigen: ${modality.label}` : `: alle Angaben zu ${modality.label} anzeigen`;
}
// Only items that do not fit on the line get a button; one stack of buttons per tile would also miss the 24 px target spacing.
function showMore(modalityId : string) {
    return !!expanded[modalityId] || !!overflow[modalityId]?.hidden;
}

onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => measureAll());
        lists.forEach((el) => observer!.observe(el));
    }

    measureAll();
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => props.row, async () => {
    await nextTick();
    measureAll();
});

function barTitle(modality : Modality) {
    const contribution = modality.score?.contribution;

    return `${modality.label}: ${valueText(modality)}${contribution ? ` · Beitrag zur Reihenfolge ${numberText(contribution)}` : ''}`;
}
</script>
<template>
    <article
        class="@container min-w-0 border-b border-border px-3 py-2 text-sm"
        :aria-labelledby="`${id}-heading`"
    >
        <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <component
                :is="`h${headingLevel}`"
                :id="`${id}-heading`"
                class="m-0 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm font-normal"
            >
                <span class="w-5 shrink-0 text-right text-xs tabular-nums text-fg-muted"><span class="sr-only">Rang </span>{{ row.rank }}</span>
                <span
                    class="shrink-0 font-mono text-xs font-bold"
                    :title="`Pseudonym ${row.patientId}`"
                ><span class="sr-only">Kurzkennung </span>{{ code }}</span>
                <DSimilarityLabel
                    class="font-semibold"
                    :label="label"
                    noun
                    :title="reason || undefined"
                />
            </component>
            <button
                v-if="reason"
                type="button"
                :class="similarityFocus"
                class="-ms-2 shrink-0 rounded-sm px-0.5 text-xs text-fg-muted hover:text-fg"
                :aria-expanded="reasonOpen"
                :aria-controls="`${id}-reason`"
                :title="reasonOpen ? 'Begründung ausblenden' : 'Begründung der Einstufung anzeigen'"
                @click="reasonOpen = !reasonOpen"
            >
                <VCIcon
                    name="fa6-solid:circle-info"
                    aria-hidden="true"
                /><span class="sr-only">Begründung der Einstufung</span>
            </button>
            <span
                class="text-xs tabular-nums text-fg-muted"
                :title="scoreTitle"
            ><span class="sr-only">{{ `${scoreLabel} ` }}</span>{{ numberText(row.S) }}</span>
            <span
                v-if="descriptor.modalityScale.kind !== 'NONE'"
                class="flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:order-last max-sm:w-full"
            >
                <span
                    v-for="modality in modalities"
                    :key="modality.id"
                    class="flex items-center gap-1"
                    :data-weighted="modality.weighted"
                    :title="barTitle(modality)"
                >
                    <VCIcon
                        :name="similarityIcon(modality.icon)"
                        :class="modality.weighted ? 'text-criterion' : 'text-fg-muted'"
                        aria-hidden="true"
                    />
                    <span class="sr-only">{{ modality.label }}: {{ valueText(modality) }}</span>
                    <span
                        class="block h-1.5 w-6 overflow-hidden rounded-full @min-[40rem]:w-8 @min-[66rem]:w-12"
                        :class="[modality.weighted ? 'bg-criterion/20' : 'bg-border',
                                 { 'bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--vc-color-fg-muted)_3px_5px)]':
                                     !modality.score?.assessable }]"
                        aria-hidden="true"
                    >
                        <span
                            v-if="modality.score?.assessable && modality.score.s !== null"
                            class="block h-full rounded-full"
                            :class="modality.weighted ? 'bg-criterion' : 'bg-fg-muted'"
                            :style="{ width: `${modality.score.s * (descriptor.modalityScale.kind === 'UNIT_INTERVAL' ? 100 : 1)}%` }"
                        />
                    </span>
                    <span
                        class="w-7 text-xs tabular-nums text-fg-muted"
                        aria-hidden="true"
                    >{{ modality.score?.assessable && modality.score.s !== null ? scoreText(modality.score.s) : '–' }}</span>
                </span>
                <span
                    v-if="row.C !== null && row.C < 1"
                    class="whitespace-nowrap text-xs text-fg-muted"
                >{{ weighted.filter(m => m.score?.assessable).length }} von {{ weighted.length }} vergleichbar</span>
            </span>
            <span class="ms-auto flex shrink-0 items-center gap-1">
                <VCButton
                    v-if="useCase"
                    as="a"
                    :href="patientHref(useCase, row.patientId)"
                    target="_blank"
                    rel="noopener"
                    title="Patient öffnen (neuer Tab)"
                    :theme-class="{ root: extend(similarityFocus) }"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                >
                    <VCIcon
                        name="fa6-solid:arrow-up-right-from-square"
                        aria-hidden="true"
                    /><span class="max-2xl:sr-only"> Patient öffnen</span><span class="sr-only"> {{ code }} (neuer Tab)</span>
                </VCButton>
                <VCButton
                    :theme-class="{ root: extend(similarityFocus) }"
                    color="neutral"
                    variant="outline"
                    size="xs"
                    :aria-label="`Vergleichen: ${code}`"
                    @click="emit('compare', row)"
                >
                    <VCIcon
                        name="fa6-solid:code-compare"
                        aria-hidden="true"
                    /><span class="max-sm:sr-only"> Vergleichen</span>
                </VCButton>
            </span>
        </div>
        <p
            v-if="reason"
            v-show="reasonOpen"
            :id="`${id}-reason`"
            class="mt-1 text-xs text-fg sm:ps-8"
        >
            <span class="font-semibold">Einstufung:</span> {{ reason }}
        </p>
        <dl class="mt-1 min-w-0 gap-x-6 text-xs leading-5 sm:ps-8 lg:columns-2">
            <div
                v-for="modality in modalities"
                :key="modality.id"
                class="flex min-w-0 break-inside-avoid items-baseline gap-1.5"
                :class="[{ 'text-fg-muted': !modality.weighted },
                         hasItems(modality) ? '' : '[&:not(:has([data-filled]))]:hidden']"
            >
                <dt class="flex shrink-0 items-baseline gap-1.5 sm:w-20">
                    <VCIcon
                        :name="similarityIcon(modality.icon)"
                        class="w-3.5 shrink-0"
                        :class="modality.weighted ? 'text-criterion' : 'text-fg-muted'"
                        aria-hidden="true"
                    /><span
                        class="truncate"
                        :class="{ 'font-semibold': modality.weighted }"
                    >{{ modality.label }}</span>
                </dt>
                <dd class="flex min-w-0 flex-1 items-start gap-1">
                    <div
                        :id="`${id}-${modality.id}-items`"
                        :ref="listRef(modality.id)"
                        class="flex min-w-0 flex-1 flex-wrap gap-x-2"
                        :class="expanded[modality.id] ? '*:overflow-visible! *:whitespace-normal!' : 'sm:max-h-5 sm:overflow-hidden'"
                    >
                        <span
                            data-item
                            class="max-w-full shrink-0 sm:truncate [&:not(:has(>:not(:empty)))]:hidden"
                        ><slot
                            name="summary"
                            :row="row"
                            variant="criterion"
                            :modality="modality.id"
                            :matched="modality.items.matches.map((m) => m.display).filter((d) : d is string => !!d)"
                        /></span>
                        <template
                            v-for="(match, index) in modality.items.matches"
                            :key="index"
                        >
                            <span class="sr-only">; </span><span
                                data-item
                                class="max-w-full shrink-0 sm:truncate rounded-full"
                                :class="toneClass(match.tone)"
                                :title="`${marker(match.tone)}${match.display ?? '–'}${match.relation ? ` · ${match.relation}` : ''}`"
                            ><template v-if="glyph(match.tone)"><span aria-hidden="true">{{ marker(match.tone) }}</span><span
                                class="sr-only"
                            >{{ markerSpeech(match.tone) }}</span></template><template
                                v-else
                            >{{ marker(match.tone) }}</template>{{ matchText(match) }}</span>
                        </template>
                        <template
                            v-for="(fact, index) in modality.items.facts"
                            :key="`f${index}`"
                        >
                            <span class="sr-only">; </span><span
                                data-item
                                class="max-w-full shrink-0 sm:truncate"
                            >{{ fact.label }}: {{ fact.query ?? '–' }} / {{ fact.candidate ?? '–' }}</span>
                        </template>
                        <template
                            v-for="(note, index) in modality.items.notes"
                            :key="`n${index}`"
                        >
                            <span class="sr-only">; </span><span
                                data-item
                                class="max-w-full shrink-0 sm:truncate"
                                :class="toneClass(note.tone)"
                            >{{ marker(note.tone) }}{{ note.text }}</span>
                        </template>
                        <span
                            v-if="onlyAncestors(modality)"
                            data-item
                            data-filled
                            class="max-w-full shrink-0 sm:truncate text-fg-muted"
                        >nur allgemeine Oberbegriffe gemeinsam</span>
                    </div>
                    <button
                        v-if="showMore(modality.id)"
                        type="button"
                        :class="similarityFocus"
                        class="shrink-0 whitespace-nowrap rounded-sm text-fg-muted underline underline-offset-2 hover:text-fg"
                        :aria-expanded="!!expanded[modality.id]"
                        :aria-controls="`${id}-${modality.id}-items`"
                        @click="toggle(modality.id)"
                    >
                        {{ moreText(modality.id) }}<span class="sr-only">{{ moreSpeech(modality) }}</span>
                    </button>
                </dd>
            </div>
        </dl>
        <p
            v-if="rowFacts.length"
            data-row-facts
            class="mt-1 mb-0 truncate text-xs leading-5 sm:ps-8"
        >
            <template
                v-for="(fact, index) in rowFacts"
                :key="index"
            >
                <span
                    v-if="index"
                    aria-hidden="true"
                > · </span><span
                    v-if="index"
                    class="sr-only"
                >; </span><template v-if="glyph(fact.tone)">
                    <span aria-hidden="true">{{ marker(fact.tone) }}</span><span
                        class="sr-only"
                    >{{ markerSpeech(fact.tone) }}</span>
                </template>{{ fact.text }}
            </template>
        </p>
        <p
            v-if="descriptor.modalityScale.text"
            class="sr-only"
        >
            {{ descriptor.modalityScale.text }}
        </p>
    </article>
</template>
