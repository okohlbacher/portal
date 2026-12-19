<script lang="ts">
import { codingDisplay } from '@dnpm-dip/vue';
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import type { NGSReportCNV } from '../../domains';

export default defineComponent({
    props: {
        entity: {
            type: Object as PropType<NGSReportCNV>,
            required: true,
        },
    },
    setup() {
        return { codingDisplay };
    },
});
</script>
<template>
    <div class="entity-card">
        <div class="flex flex-row">
            <div
                class="flex flex-col"
                style="flex: 1 1 0;"
            >
                <div v-if="entity.chromosome?.display || entity.chromosome?.code">
                    <strong>Chromosom</strong> <small>{{ entity.chromosome.display || entity.chromosome.code }}</small>
                </div>
                <div>
                    <strong>Art</strong> <small>{{ codingDisplay(entity.type) }}</small>
                </div>
                <div v-if="entity.reportedAffectedGenes">
                    <strong>Betroffene Gene</strong>
                    <template
                        v-for="(item, idx) in entity.reportedAffectedGenes"
                        :key="idx"
                    >
                        {{ idx > 0 ? ', ' : '' }} {{ item.display || item.code }}
                    </template>
                </div>
                <div v-if="entity.startRange">
                    <strong>Anfangsbereich</strong> <small>{{ entity.startRange.start }} - {{ entity.startRange.end }}</small>
                </div>

                <div v-if="entity.endRange">
                    <strong>Endbereich</strong> <small>{{ entity.endRange.start }} - {{ entity.endRange.end }}</small>
                </div>
            </div>
            <div
                class="ms-3 flex flex-col"
                style="flex: 1 1 0;"
            >
                <div v-if="entity.totalCopyNumber">
                    <strong>Kopienzahl (insgesamt)</strong> <small>{{ entity.totalCopyNumber }}</small>
                </div>
                <div v-if="entity.relativeCopyNumber">
                    <strong>Kopienzahl (relativ)</strong> <small>{{ entity.relativeCopyNumber }}</small>
                </div>
                <div v-if="entity.copyNumberNeutralLoH">
                    <strong>Kopienzahl (LoH)</strong>
                    <template
                        v-for="(item, idx) in entity.copyNumberNeutralLoH"
                        :key="idx"
                    >
                        {{ idx > 0 ? ', ' : '' }} {{ item.display || item.code }}
                    </template>
                </div>

                <div v-if="entity.cnA">
                    <strong>CNA</strong> <small>{{ entity.cnA.toFixed(2) }}</small>
                </div>

                <div v-if="entity.cnB">
                    <strong>CNB</strong> <small>{{ entity.cnB.toFixed(2) }}</small>
                </div>
            </div>
        </div>
    </div>
</template>
