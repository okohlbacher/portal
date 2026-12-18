<script lang="ts">
import { DCodingCommaList } from '@dnpm-dip/vue';
import type { PropType } from 'vue';
import { defineComponent } from 'vue';
import type { NGSRNAFusion } from '../../domains';

export default defineComponent({
    components: { DCodingCommaList },
    props: {
        entity: {
            type: Object as PropType<NGSRNAFusion>,
            required: true,
        },
    },
});
</script>
<template>
    <div class="entity-card">
        <div v-if="entity.localization">
            <strong>Lokalisierung</strong> <DCodingCommaList :items="entity.localization" />
        </div>

        <div class="flex flex-row">
            <div
                class="flex flex-col"
                style="flex: 1 1 0;"
            >
                <h4 class="text-sm font-semibold text-fg!">
                    5'-Partner
                </h4>
                <div>
                    <strong>Gen</strong> {{ entity.fusionPartner5prime.gene.display }}
                </div>
                <div v-if="entity.fusionPartner5prime.chromosome">
                    <strong>Chromosom</strong> <small>{{ entity.fusionPartner5prime.chromosome }}</small>
                </div>
                <div>
                    <strong>Position</strong> <small>{{ entity.fusionPartner5prime.position }}</small>
                </div>
            </div>
            <div
                class="flex flex-col"
                style="flex: 1 1 0;"
            >
                <h4 class="text-sm font-semibold text-fg!">
                    3'-Partner
                </h4>
                <div>
                    <strong>Gen</strong> {{ entity.fusionPartner3prime.gene.display }}
                </div>
                <div v-if="entity.fusionPartner3prime.chromosome">
                    <strong>Chromosom</strong> <small>{{ entity.fusionPartner3prime.chromosome }}</small>
                </div>
                <div>
                    <strong>Position</strong> <small>{{ entity.fusionPartner3prime.position }}</small>
                </div>
            </div>
        </div>
    </div>
</template>
