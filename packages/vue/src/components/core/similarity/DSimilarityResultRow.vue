<script setup lang="ts">
import { extend } from '@vuecs/core';
import { numberText, similarityFocus  } from './utils';
import type { CompactRow, MetricDescriptor } from '@dnpm-dip/http-kit';
import { computed, onUpdated, ref } from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import DSimilarityRowItems from './DSimilarityRowItems.vue';
import DSimilarityLabel from './DSimilarityLabel.vue';
import { similarityIcon } from './icons';
import type { SimilarityRowScope } from './types';

defineSlots<{ summary? : (scope : SimilarityRowScope) => unknown }>();

const props = defineProps<{ descriptor : MetricDescriptor, row : CompactRow }>();
const summaryElement = ref<HTMLElement>();

onUpdated(() => {
    if (summaryElement.value) {
        summaryElement.value.title = summaryElement.value.textContent?.trim() ?? '';
    }
});

const emit = defineEmits<{ compare : [row : CompactRow] }>();
const rowItems = computed(() => [
    ...(props.row.rowItems ? [props.row.rowItems] : []),
    ...props.descriptor.modalities.flatMap((m) => {
        const score = props.row.modalities.find((entry) => entry.modality === m.id);

        return score ? [score.rowItems] : [];
    }),
]);
const label = computed(() => props.descriptor.labels.find((l) => l.id === props.row.label));
const allModalities = computed(() => props.descriptor.modalities.map((m) => ({
    ...m,
    score: props.row.modalities.find((s) => s.modality === m.id),
})));
const modalities = computed(() => allModalities.value.filter((m) => props.descriptor.aggregation.kind !== 'WEIGHTED_SUM' ||
    (m.score?.w ?? m.score?.step ?? 0) > 0));
const weighted = computed(() => props.row.modalities.filter((m) => (m.w ?? m.step ?? 0) > 0));

function scoreText(score : number) {
    return props.descriptor.modalityScale.kind === 'PERCENTILE' ? `${numberText(score, 1)} %` : numberText(score);
}
function valueText(score : CompactRow['modalities'][number] | undefined) {
    if (!score?.assessable) {
        return 'nicht vergleichbar';
    }

    return score.s === null ? 'nicht bewertet' : scoreText(score.s);
}
function narrowValue(modality : typeof allModalities.value[number]) {
    if (props.descriptor.aggregation.kind === 'WEIGHTED_SUM' && (modality.score?.w ?? modality.score?.step ?? 0) === 0) {
        return 'nicht gewichtet';
    }

    return valueText(modality.score);
}
function modalityTitle(modality : typeof modalities.value[number]) {
    const contribution = modality.score?.contribution;

    return `${modality.label}: ${valueText(modality.score)}${contribution == null ? '' : ` · Beitrag zur Reihenfolge ${numberText(contribution)}`}`;
}
</script>
<template>
    <article
        class="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_auto]
                    sm:grid-cols-[2rem_var(--label-col)_minmax(0,1fr)_auto]
                    items-center gap-x-2 gap-y-0.5 border-b border-border px-3 py-1.5 text-sm"
    >
        <span
            class="col-start-1 row-start-1 text-right tabular-nums text-fg-muted"
        ><span class="sr-only">Rang </span>{{ row.rank }}</span>
        <DSimilarityLabel
            class="col-start-2 row-start-1 justify-self-start"
            :label="label"
        />
        <span class="sr-only">Rangwert {{ numberText(row.S) }}</span>
        <DSimilarityRowItems
            class="col-span-3 col-start-1 row-start-2 min-w-0 sm:col-span-2 sm:col-start-3 sm:row-start-1"
            :items="rowItems"
            :row-items="row.rowItems"
        />
        <div
            ref="summaryElement"
            class="col-span-3 col-start-1 row-start-3 min-w-0 line-clamp-2 text-sm
                   sm:col-span-2 sm:col-start-2 sm:row-start-2 sm:line-clamp-none sm:truncate"
            :title="summaryElement?.textContent?.trim()"
        >
            <slot
                name="summary"
                :row="row"
                variant="compact"
            >
                –
            </slot>
        </div>
        <VCButton
            :theme-class="{ root: extend(similarityFocus) }"
            class="col-start-3 row-start-1 sm:col-start-4 sm:row-start-2"
            color="neutral"
            variant="outline"
            size="sm"
            @click="emit('compare', row)"
        >
            <VCIcon
                name="fa6-solid:code-compare"
                aria-hidden="true"
            /> Vergleichen
        </VCButton>
        <div
            v-if="modalities.length && descriptor.modalityScale.kind !== 'NONE'"
            class="hidden flex-wrap items-end gap-x-3 sm:col-span-3 sm:col-start-2 sm:row-start-3 sm:flex"
        >
            <div
                v-for="modality in modalities"
                :key="modality.id"
                class="shrink-0 text-xs sm:w-24"
                :title="modalityTitle(modality)"
            >
                <span class="sm:sr-only">{{ modality.label }}: {{ valueText(modality.score) }}</span>
                <div
                    class="hidden items-center justify-between sm:flex"
                    aria-hidden="true"
                >
                    <VCIcon :name="similarityIcon(modality.icon)" />
                    <span class="tabular-nums">{{ modality.score?.assessable && modality.score.s !== null ?
                        scoreText(modality.score.s) : '–' }}</span>
                </div>
                <div
                    class="relative hidden h-1.5 sm:block"
                    aria-hidden="true"
                >
                    <div
                        class="absolute inset-x-0 top-px h-1 rounded-full bg-fg/10"
                        :class="{ 'bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--vc-color-fg-muted)_3px_5px)]':
                            !modality.score?.assessable }"
                    >
                        <div
                            v-if="modality.score?.assessable && modality.score.s !== null"
                            class="h-1 rounded-full bg-primary-400 dark:bg-primary-500"
                            :style="{ width: `${modality.score.s * (descriptor.modalityScale.kind === 'UNIT_INTERVAL' ? 100 : 1)}%` }"
                        />
                    </div>
                    <span class="absolute right-0 top-0 h-1.5 w-px bg-fg-muted" />
                </div>
            </div>
            <span
                v-if="row.C !== null && row.C < 1"
                class="whitespace-nowrap text-xs text-fg-muted"
                :title="`vergleichbar in ${weighted.filter(m => m.assessable).length} von ${weighted.length} gewichteten Bereichen`"
            >
                <span aria-hidden="true">{{ weighted.filter(m => m.assessable).length }} von {{ weighted.length }} vergleichbar</span>
                <span class="sr-only">
                    vergleichbar in {{ weighted.filter(m => m.assessable).length }} von {{ weighted.length }} gewichteten Bereichen
                </span>
            </span>
        </div>
        <p
            v-if="allModalities.length && descriptor.modalityScale.kind !== 'NONE'"
            class="col-span-3 col-start-1 row-start-4 text-xs tabular-nums sm:hidden"
        >
            <template
                v-for="(modality, index) in allModalities"
                :key="modality.id"
            >
                {{ index ? ' · ' : '' }}{{ modality.label }} {{ narrowValue(modality) }}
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
