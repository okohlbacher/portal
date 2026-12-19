<script setup lang="ts">
import { formatDate } from '@dnpm-dip/vue';
import { computed } from 'vue';
import type { PatientRecord } from '../../domains';
import { summarizePatientRecord } from './patient-record-summary';

const props = defineProps<{ record: PatientRecord }>();

const parts = computed(() => {
    const summary = summarizePatientRecord(props.record);
    const output: { text: string, strong?: boolean }[] = [];

    output.push({ text: summary.diagnosis ?? 'keine kodierte Diagnose' });

    if (summary.status) {
        output.push({ text: summary.status, strong: true });
    }

    if (summary.genes.length > 0) {
        output.push({ text: summary.genes.join(', ') + (summary.moreGenes > 0 ? ` und ${summary.moreGenes} weitere` : ''), strong: true });
    } else {
        output.push({ text: props.record.ngsReports?.length ? 'keine Varianten berichtet' : 'kein NGS-Bericht' });
    }

    output.push({ text: summary.lastBoardDecision ? `letzter Beschluss ${formatDate(summary.lastBoardDecision)}` : 'kein Beschluss' });

    return output;
});
</script>
<template>
    <p class="mb-0 text-sm text-fg-muted">
        <template
            v-for="(part, index) in parts"
            :key="index"
        >
            <template v-if="index > 0">
                <span aria-hidden="true"> · </span><span class="sr-only">; </span>
            </template><span :class="{ 'font-medium text-fg': part.strong }">{{ part.text }}</span>
        </template>
    </p>
</template>
