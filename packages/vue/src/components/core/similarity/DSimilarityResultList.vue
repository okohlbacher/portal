<script setup lang="ts">
import type { CompactRow, MetricDescriptor } from '@dnpm-dip/http-kit';
import { extend } from '@vuecs/core';
import { VCEmptyState } from '@vuecs/elements';
import DSimilaritySkeletonRows from './DSimilaritySkeletonRows.vue';
import { computed } from 'vue';
import { VCIcon } from '@vuecs/icon';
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
        <p
            v-if="rows.length && descriptor.modalityScale.kind !== 'NONE'"
            class="mb-1 px-[calc(0.75rem+1px)] text-xs text-fg-muted"
        >
            Balken: Übereinstimmung je Kriterium{{ descriptor.modalityScale.kind === 'UNIT_INTERVAL' ? ' (0 bis 1)' : '' }} ·
            blass: nicht gewichtet · <span
                class="inline-block h-2 w-3 bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--vc-color-fg-muted)_3px_5px)]"
                aria-hidden="true"
            /> nicht vergleichbar
        </p>
        <ul
            v-if="rows.length"
            class="rounded-md border border-border bg-bg"
            :class="{ 'opacity-60': loading }"
            :aria-busy="loading"
        >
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
                            class="normal-case tracking-normal"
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
