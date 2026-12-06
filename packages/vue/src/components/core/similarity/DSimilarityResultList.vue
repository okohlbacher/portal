<script setup lang="ts">
import type { CompactRow, MetricDescriptor } from '@dnpm-dip/http-kit';
import { extend } from '@vuecs/core';
import { VCEmptyState } from '@vuecs/elements';
import DSimilaritySkeletonRows from './DSimilaritySkeletonRows.vue';
import { computed } from 'vue';
import { VCIcon } from '@vuecs/icon';
import { similarityIcon } from './icons';
import DSimilarityLabel from './DSimilarityLabel.vue';
import DSimilarityResultRow from './DSimilarityResultRow.vue';
import type { SimilarityRowScope } from './types';

defineSlots<{ summary? : (scope : SimilarityRowScope) => unknown }>();

const props = defineProps<{
    descriptor : MetricDescriptor,
    rows : CompactRow[],
    sortMode? : string,
    loading? : boolean,
    failed? : boolean
}>();
const divider = computed(() => {
    if (props.sortMode !== 'LABEL') {
        return -1;
    }

    return props.rows.findIndex((r) => (props.descriptor.labels.find((l) => l.id === r.label)?.rank ?? 0) < props.descriptor.hitMinRank);
});
const labelColumn = computed(() => `max(6rem, calc(${Math.max(0, ...props.descriptor.labels.map((l) => `${l.symbol ? `${l.symbol} ` : ''}${l.text}`.length))}ch + 2rem))`);
const heads = computed(() => props.descriptor.modalities.filter((m) => props.descriptor.aggregation.kind !== 'WEIGHTED_SUM' ||
    props.rows.some((r) => r.modalities.some((s) => s.modality === m.id && (s.w ?? s.step ?? 0) > 0))));
const unweighted = computed(() => props.descriptor.modalities.filter((m) => !heads.value.includes(m)).map((m) => m.label).join(', '));
const notComparable = computed(() => props.rows.some((r) => r.modalities.some((s) => !s.assessable && heads.value.some((m) => m.id === s.modality))));
function groupLabel(index : number) {
    return props.descriptor.labels.find((l) => l.id === props.rows[index]?.label);
}

const emit = defineEmits<{ compare : [row : CompactRow] }>();
</script>
<template>
    <section
        tabindex="-1"
        aria-label="Ähnliche Patienten"
        class="min-w-0"
    >
        <VCEmptyState
            v-if="!rows.length && !loading && !failed"
            role="status"

            :theme-class="{ root: extend('rounded-md border border-solid border-border'), description: 'text-sm font-light' }"
        >
            <template #default>
                <p class="text-sm font-semibold text-fg">
                    Kein Fall erfüllt die aktuellen Bedingungen.
                </p>
                <p>Nehmen Sie „muss übereinstimmen“ bei einem Merkmal zurück oder senken Sie die Mindestübereinstimmung.</p>
            </template>
            <template #icon>
                <VCIcon
                    name="fa6-solid:user-injured"
                    aria-hidden="true"
                />
            </template>
        </VCEmptyState>
        <DSimilaritySkeletonRows v-if="loading && !rows.length" />
        <ul
            v-if="rows.length"
            class="rounded-md border border-border bg-bg"
            :class="{ 'opacity-60': loading }"
            :style="{ '--label-col': labelColumn }"
            :aria-busy="loading"
        >
            <li
                v-if="descriptor.modalities.length && descriptor.modalityScale.kind !== 'NONE'"
                class="sticky top-14 z-10 hidden grid-cols-[2rem_var(--label-col)_minmax(0,1fr)_auto]
                       gap-x-2 border-b border-border bg-bg px-3 py-1 sm:grid"
            >
                <div class="col-span-3 col-start-2 flex min-w-0 flex-wrap items-center gap-x-3 text-xs leading-4 xl:flex-nowrap">
                    <span
                        v-for="modality in heads"
                        :key="modality.id"
                        class="w-24 shrink-0 hyphens-auto font-semibold"
                    ><VCIcon
                        :name="similarityIcon(modality.icon)"
                        aria-hidden="true"
                    /> {{ modality.label }}</span>
                    <span
                        v-if="unweighted"
                        class="min-w-0 text-fg-muted xl:truncate"
                        :title="`nicht gewichtet: ${unweighted}`"
                    >nicht gewichtet: {{ unweighted }}</span>
                    <span
                        v-if="notComparable"
                        class="shrink-0 whitespace-nowrap text-fg-muted"
                    ><span
                        class="inline-block h-2 w-3 bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--vc-color-fg-muted)_3px_5px)]"
                        aria-hidden="true"
                    /> nicht vergleichbar</span>
                </div>
            </li>
            <template
                v-for="(row, index) in rows"
                :key="row.patientId"
            >
                <li
                    v-if="sortMode === 'LABEL' && (index === 0 ? divider === 0 : row.label !== rows[index - 1]?.label)"
                    class="border-b border-border bg-bg-muted px-3 py-1 text-fg"
                >
                    <h3 class="section-label mb-0 flex! items-center gap-1 text-fg! leading-4">
                        <DSimilarityLabel
                            :label="groupLabel(index)"
                            size="xs"
                            class="normal-case tracking-normal py-0!"
                            :class="{ 'text-fg!': groupLabel(index)?.tone === 'NONE' }"
                        />
                        <span
                            v-if="index === divider"
                            class="min-w-0 truncate text-xs font-semibold normal-case tracking-normal"
                            title="Weitere Fälle unterhalb der Trefferschwelle"
                        >Weitere Fälle unterhalb der Trefferschwelle</span>
                    </h3>
                </li>
                <li class="last:[&_article]:border-b-0">
                    <DSimilarityResultRow
                        :descriptor="descriptor"
                        :row="row"
                        @compare="emit('compare', $event)"
                    >
                        <template #summary="scope">
                            <slot
                                name="summary"
                                v-bind="scope"
                            >
                                –
                            </slot>
                        </template>
                    </DSimilarityResultRow>
                </li>
            </template>
        </ul>
    </section>
</template>
