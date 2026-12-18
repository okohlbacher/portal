<script lang="ts">
import { codingDisplay, formatDate } from '@dnpm-dip/vue';
import type { PropType } from 'vue';
import { defineNuxtComponent } from '#app';
import { VCIcon } from '@vuecs/icon';
import RCopyNumberVariant from '../../../../../components/core/RCopyNumberVariant.vue';
import RSmallVariant from '../../../../../components/core/RSmallVariant.vue';
import RStructuralVariant from '../../../../../components/core/RStructuralVariant.vue';
import type { PatientRecord, QuerySession } from '../../../../../domains';

export default defineNuxtComponent({
    components: {
        VCIcon,
        RStructuralVariant,
        RCopyNumberVariant,
        RSmallVariant,
    },
    props: {
        entity: {
            type: Object as PropType<QuerySession>,
            required: true,
        },
        record: {
            type: Object as PropType<PatientRecord>,
            required: true,
        },
    },
    setup() {
        return { codingDisplay, formatDate };
    },
});
</script>
<template>
    <h2 class="section-label mb-2">
        NGS-Berichte
    </h2>
    <div class="entity-card-group flex-col">
        <template
            v-for="(item, key) in record.ngsReports"
            :key="key"
        >
            <div class="entity-card">
                <div class="mb-3">
                    <div class="flex flex-wrap -mx-2">
                        <div class="flex-1 basis-0 px-2">
                            <div>
                                <div><strong><VCIcon name="fa6-solid:clock" /> Datum</strong> {{ formatDate(item.issuedOn) }}</div>
                                <div v-if="codingDisplay(item.type)">
                                    <strong><VCIcon name="fa6-solid:keyboard" /> Art</strong>
                                    {{ codingDisplay(item.type) }}
                                </div>
                                <!--
                                <div><strong><VCIcon name="fa6-solid:microscope" /> Labor</strong> {{ item.performingLab.display }}</div>
                                -->
                            </div>
                        </div>
                        <div class="flex-1 basis-0 px-2">
                            <div v-if="codingDisplay(item.sequencingInfo?.platform)">
                                <strong><VCIcon name="fa6-solid:dna" /> Sequenzierplattform</strong>
                                {{ codingDisplay(item.sequencingInfo.platform) }}
                            </div>
                            <div v-if="codingDisplay(item.conclusion)">
                                <strong><VCIcon name="fa6-solid:lightbulb" /> Schlussfolgerung</strong>
                                {{ codingDisplay(item.conclusion) }}
                            </div>
                        </div>
                        <div class="flex-1 basis-0 px-2">
                            <div v-if="item.sequencingInfo?.kit">
                                <strong><VCIcon name="fa6-solid:toolbox" /> Kit</strong> {{ item.sequencingInfo.kit }}
                            </div>
                            <template v-if="item.results?.autozygosity?.value !== undefined && item.results.autozygosity.value !== null">
                                <div>
                                    <strong><VCIcon name="fa6-solid:retweet" /> Autozygotie</strong>
                                    {{ item.results.autozygosity.value }}
                                </div>
                            </template>
                        </div>
                    </div>
                </div>

                <div class="flex flex-wrap -mx-2">
                    <div
                        v-if="item.results && item.results.smallVariants"
                        class="flex-1 basis-0 px-2"
                    >
                        <h3 class="section-label mb-2">
                            Kleine Varianten (SNV/Indel)
                        </h3>
                        <div class="flex flex-col gap-2">
                            <template
                                v-for="variant in item.results.smallVariants"
                                :key="variant.id"
                            >
                                <RSmallVariant
                                    :query-id="entity.id"
                                    :entity="variant"
                                />
                            </template>
                        </div>
                    </div>
                    <div
                        v-if="item.results && item.results.copyNumberVariants"
                        class="flex-1 basis-0 px-2"
                    >
                        <h3 class="section-label mb-2">
                            Kopienzahlvarianten (CNV)
                        </h3>
                        <div class="flex flex-col gap-2">
                            <template
                                v-for="variant in item.results.copyNumberVariants"
                                :key="variant.id"
                            >
                                <RCopyNumberVariant
                                    :query-id="entity.id"
                                    :entity="variant"
                                />
                            </template>
                        </div>
                    </div>
                    <div
                        v-if="item.results && item.results.structuralVariants"
                        class="flex-1 basis-0 px-2"
                    >
                        <h3 class="section-label mb-2">
                            Strukturvarianten
                        </h3>
                        <div class="flex flex-col gap-2">
                            <template
                                v-for="variant in item.results.structuralVariants"
                                :key="variant.id"
                            >
                                <RStructuralVariant
                                    :query-id="entity.id"
                                    :entity="variant"
                                />
                            </template>
                        </div>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>
