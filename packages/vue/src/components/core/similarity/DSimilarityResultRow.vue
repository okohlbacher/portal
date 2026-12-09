<script setup lang="ts">
import { shortId } from '@dnpm-dip/kit';
import { extend } from '@vuecs/core';
import {
    marker,
    numberText,
    similarityFocus,
    toneClass,
} from './utils';
import type { CompactRow, MetricDescriptor } from '@dnpm-dip/http-kit';
import { computed } from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import DSimilarityLabel from './DSimilarityLabel.vue';
import { similarityIcon } from './icons';
import type { SimilarityRowScope } from './types';

defineSlots<{ summary? : (scope : SimilarityRowScope) => unknown }>();

const props = defineProps<{ descriptor : MetricDescriptor, row : CompactRow }>();
const emit = defineEmits<{ compare : [row : CompactRow] }>();
const label = computed(() => props.descriptor.labels.find((l) => l.id === props.row.label));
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
    ...(props.row.rowItems?.matches ?? []).map((m) => `${marker(m.tone)}${m.display ?? '–'}${m.relation ? ` · ${m.relation}` : ''}`),
    ...(props.row.rowItems?.facts ?? []).map((f) => `${f.label}: ${f.query ?? '–'} / ${f.candidate ?? '–'}`),
]);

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
    return modality.items.matches.length + modality.items.facts.length + modality.items.notes.length > 0;
}
function barTitle(modality : Modality) {
    const contribution = modality.score?.contribution;

    return `${modality.label}: ${valueText(modality)}${contribution ? ` · Beitrag zur Reihenfolge ${numberText(contribution)}` : ''}`;
}
</script>
<template>
    <article class="min-w-0 border-b border-border px-3 py-2 text-sm">
        <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span class="w-5 shrink-0 text-right text-xs tabular-nums text-fg-muted"><span class="sr-only">Rang </span>{{ row.rank }}</span>
            <span
                class="shrink-0 font-mono text-xs font-bold"
                :title="`Pseudonym ${row.patientId}`"
            ><span class="sr-only">Kurzkennung </span>{{ shortId(row.patientId) }}</span>
            <DSimilarityLabel
                class="font-semibold"
                :label="label"
                :title="row.rowItems?.notes.map((n) => `${marker(n.tone)}${n.text}`).join(' · ') || undefined"
            />
            <span
                class="text-xs tabular-nums text-fg-muted"
                title="Rangwert: gewichtete Summe der Kriterien, 0 bis 1; bestimmt die Reihenfolge innerhalb einer Stufe"
            ><span class="sr-only">Rangwert </span>{{ numberText(row.S) }}</span>
            <span
                v-if="descriptor.modalityScale.kind !== 'NONE'"
                class="flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:order-last max-sm:w-full"
            >
                <span
                    v-for="modality in modalities"
                    :key="modality.id"
                    class="flex items-center gap-1"
                    :class="{ 'opacity-40': !modality.weighted }"
                    :title="barTitle(modality)"
                >
                    <VCIcon
                        :name="similarityIcon(modality.icon)"
                        class="text-criterion"
                        aria-hidden="true"
                    />
                    <span class="sr-only">{{ modality.label }}: {{ valueText(modality) }}</span>
                    <span
                        class="block h-1.5 w-6 overflow-hidden rounded-full bg-criterion/20 sm:w-12"
                        :class="{ 'bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--vc-color-fg-muted)_3px_5px)]':
                            !modality.score?.assessable }"
                        aria-hidden="true"
                    >
                        <span
                            v-if="modality.score?.assessable && modality.score.s !== null"
                            class="block h-full rounded-full bg-criterion"
                            :style="{ width: `${modality.score.s * (descriptor.modalityScale.kind === 'UNIT_INTERVAL' ? 100 : 1)}%` }"
                        />
                    </span>
                    <span
                        class="hidden w-7 text-xs tabular-nums text-fg-muted sm:inline"
                        aria-hidden="true"
                    >{{ modality.score?.assessable && modality.score.s !== null ? scoreText(modality.score.s) : '–' }}</span>
                </span>
                <span
                    v-if="row.C !== null && row.C < 1"
                    class="whitespace-nowrap text-xs text-fg-muted"
                >{{ weighted.filter(m => m.score?.assessable).length }} von {{ weighted.length }} vergleichbar</span>
            </span>
            <VCButton
                :theme-class="{ root: extend(similarityFocus) }"
                class="ms-auto"
                color="neutral"
                variant="outline"
                size="xs"
                aria-label="Vergleichen"
                @click="emit('compare', row)"
            >
                <VCIcon
                    name="fa6-solid:code-compare"
                    aria-hidden="true"
                /><span class="max-sm:sr-only"> Vergleichen</span>
            </VCButton>
        </div>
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
                        class="w-3.5 shrink-0 text-criterion"
                        :class="{ 'opacity-40': !modality.weighted }"
                        aria-hidden="true"
                    /><span
                        class="truncate max-sm:sr-only"
                        :class="{ 'font-semibold': modality.weighted }"
                    >{{ modality.label }}</span>
                </dt>
                <dd class="min-w-0 flex-1 max-sm:line-clamp-2 sm:truncate">
                    <slot
                        name="summary"
                        :row="row"
                        variant="criterion"
                        :modality="modality.id"
                        :matched="modality.items.matches.map((m) => m.display).filter((d) : d is string => !!d)"
                    />
                    <span
                        v-for="(match, index) in modality.items.matches"
                        :key="index"
                        class="ms-1 rounded-full px-1"
                        :class="toneClass(match.tone)"
                    >{{ marker(match.tone) }}{{ match.display ?? '–' }}{{ match.relation ? ` · ${match.relation}` : '' }}</span>
                    <span
                        v-for="(fact, index) in modality.items.facts"
                        :key="`f${index}`"
                        class="ms-1"
                    >{{ fact.label }}: {{ fact.query ?? '–' }} / {{ fact.candidate ?? '–' }}</span>
                    <span
                        v-for="(note, index) in modality.items.notes"
                        :key="`n${index}`"
                        class="ms-1"
                        :class="toneClass(note.tone)"
                    >{{ marker(note.tone) }}{{ note.text }}</span>
                    <span
                        v-if="!modality.score?.assessable"
                        class="ms-1 text-fg-muted"
                    >(nicht vergleichbar)</span>
                </dd>
            </div>
            <div
                v-if="rowFacts.length"
                class="break-inside-avoid truncate"
            >
                {{ rowFacts.join(' · ') }}
            </div>
        </dl>
        <p
            v-if="descriptor.modalityScale.text"
            class="sr-only"
        >
            {{ descriptor.modalityScale.text }}
        </p>
    </article>
</template>
