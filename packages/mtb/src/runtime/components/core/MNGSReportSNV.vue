<script lang="ts">
import { DCodingCommaList } from '@dnpm-dip/vue';
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import type { NGSReportSNV } from '../../domains';

export default defineComponent({
    components: { DCodingCommaList },
    props: {
        entity: {
            type: Object as PropType<NGSReportSNV>,
            required: true,
        },
    },
    setup() {
        const frequencyText = (value: unknown) => (typeof value === 'number' ? value.toLocaleString('de-DE', { maximumFractionDigits: 4 }) : value);

        return { frequencyText };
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
                <div>
                    <strong>Gen</strong> {{ entity.gene.display }}
                </div>
                <div v-if="entity.chromosome?.display || entity.chromosome?.code">
                    <strong>Chromosom</strong> <small>{{ entity.chromosome.display || entity.chromosome.code }}</small>
                </div>
                <template
                    v-if="entity.proteinChange"
                >
                    <div>
                        <strong>Protein-Änderung</strong> <small>{{ entity.proteinChange }}</small>
                    </div>
                </template>
                <template
                    v-if="entity.dnaChange"
                >
                    <div>
                        <strong>DNA-Änderung</strong> <small>{{ entity.dnaChange }}</small>
                    </div>
                </template>
                <div>
                    <strong>Lesetiefe</strong> <small>{{ entity.readDepth }}</small>
                </div>
            </div>
            <div
                class="flex flex-col"
                style="flex: 1 1 0;"
            >
                <div v-if="entity.localization">
                    <strong>Lokalisierung</strong> <DCodingCommaList :items="entity.localization" />
                </div>
                <div v-if="entity.interpretation">
                    <strong>Interpretation</strong> <small>{{ entity.interpretation.display }}</small>
                </div>
                <div>
                    <strong>Ref-Allel</strong> <small>{{ entity.refAllele }}</small>
                </div>
                <div>
                    <strong>Alt-Allel</strong> <small>{{ entity.altAllele }}</small>
                </div>

                <div>
                    <strong>Allelfrequenz</strong> <small>{{ frequencyText(entity.allelicFrequency) }}</small>
                </div>
            </div>
        </div>
    </div>
</template>
