<script lang="ts">
import {
    DCodingCommaList,
    DCodingText,
    DCommaList,
    DPatient,
    formatDate,
    formatPeriod,
} from '@dnpm-dip/vue';
import { VCIcon } from '@vuecs/icon';
import type { PropType } from 'vue';
import { defineNuxtComponent } from '#app';
import type { PatientRecord, QuerySession } from '../../../../../domains';

export default defineNuxtComponent({
    components: {
        DCodingText,
        DCodingCommaList,
        DCommaList,
        DPatient,
        VCIcon,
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
        // Name the code system where the code alone does not (Alpha-ID-SE codes look like `I117844`).
        const codeText = (item: { code: string, system?: string }) => {
            const system = (item.system ?? '').toLowerCase();

            if (system.includes('alpha-id') || (!system && /^I\d{4,}$/.test(item.code))) {
                return `Alpha-ID-SE ${item.code}`;
            }

            if (system.includes('icd-10')) {
                return `ICD-10-GM ${item.code}`;
            }

            if ((system.includes('orpha') || system.includes('ordo')) && !item.code.startsWith('ORPHA:')) {
                return `ORPHA:${item.code}`;
            }

            return item.code;
        };

        return {
            codeText, 
            formatDate, 
            formatPeriod, 
        };
    },
});
</script>
<template>
    <div>
        <DPatient
            class="mb-4"
            :entity="record.patient"
        />

        <div class="flex flex-wrap -mx-2 mb-3">
            <div class="flex-1 basis-0 px-2">
                <h2 class="section-label mb-2">
                    Fall
                </h2>

                <div class="entity-card-group flex-col">
                    <template
                        v-for="(item) in record.episodesOfCare"
                        :key="item.id"
                    >
                        <div class="entity-card">
                            <div v-if="item.transferTan">
                                <strong><VCIcon name="fa6-solid:id-card" /> TransferTan</strong>
                                {{ item.transferTan }}
                            </div>
                            <div>
                                <strong><VCIcon name="fa6-solid:clock" /> Zeitraum</strong>
                                {{ formatPeriod(item.period) }}
                            </div>
                        </div>
                    </template>
                </div>
            </div>
            <div class="flex-1 basis-0 px-2">
                <h2 class="section-label mb-2">
                    Diagnose
                </h2>
                <div class="flex flex-col gap-2">
                    <template
                        v-for="(diagnosis, key) in record.diagnoses"
                        :key="key"
                    >
                        <div
                            class="entity-card"
                        >
                            <div>
                                <strong><VCIcon name="fa6-solid:clock" /> Erfasst am</strong>
                                {{ formatDate(diagnosis.recordedOn) }}
                            </div>
                            <div v-if="diagnosis.familyControlLevel">
                                <strong><VCIcon name="fa6-solid:house-user" /> Familienkontrolle</strong> <DCodingText
                                    :entity="diagnosis.familyControlLevel"
                                />
                            </div>
                            <div v-if="diagnosis.missingCodeReason">
                                <strong><VCIcon name="fa6-solid:circle-question" /> Grund für fehlenden Code</strong> <DCodingText
                                    :entity="diagnosis.missingCodeReason"
                                />
                            </div>
                            <div>
                                <strong><VCIcon name="fa6-solid:tags" /> Kategorien</strong>
                                <template
                                    v-for="item in diagnosis.codes"
                                    :key="item.code"
                                >
                                    <span class="ms-1 inline-flex gap-1 rounded-full border border-border bg-bg px-2 py-0.5 text-xs">
                                        <span
                                            v-if="item.display"
                                            class="font-mono"
                                        >{{ codeText(item) }}</span>
                                        {{ item.display || item.code }}
                                    </span>
                                </template>
                            </div>
                            <div>
                                <strong><VCIcon name="fa6-solid:spinner" /> Status</strong>
                                {{ diagnosis.verificationStatus.display }}
                            </div>
                        </div>
                    </template>
                </div>
            </div>
        </div>

        <div class="mb-3">
            <h2 class="section-label mb-2">
                HPO
            </h2>
            <div class="entity-card">
                <div>
                    <strong><VCIcon name="fa6-solid:tags" /> Terme</strong>
                    <template
                        v-for="(item, key) in record.hpoTerms"
                        :key="key"
                    >
                        <span class="ms-1 inline-flex rounded-full border border-border bg-bg px-2 py-0.5 text-xs">
                            {{ item.value.display || item.value.code }}
                        </span>
                    </template>
                </div>
            </div>
        </div>

        <div v-if="record.therapies">
            <h2 class="section-label mb-2">
                Therapien
            </h2>
            <div class="flex flex-col gap-2">
                <template
                    v-for="(item, index) in record.therapies"
                    :key="index"
                >
                    <div
                        v-if="item.history[0]"
                        class="entity-card"
                    >
                        <div v-if="item.history[0].category">
                            <strong><VCIcon name="fa6-solid:tags" /> Status</strong>
                            {{ item.history[0].category.display || item.history[0].category.code }}
                        </div>
                        <div v-if="item.history[0].type">
                            <strong><VCIcon name="fa6-solid:layer-group" /> Art</strong>
                            {{ item.history[0].type.display || item.history[0].type.code }}
                        </div>
                        <div v-if="item.history[0].medication">
                            <strong><VCIcon name="fa6-solid:pills" /> Medikation</strong> <DCodingCommaList :items="item.history[0].medication" />
                        </div>
                        <div v-if="item.history[0].period">
                            <strong><VCIcon name="fa6-solid:calendar-days" /> Zeitraum</strong>
                            {{ formatPeriod(item.history[0].period) }}
                        </div>
                        <div v-if="item.history[0].notes">
                            <strong><VCIcon name="fa6-solid:note-sticky" /> Notiz</strong> <DCommaList :items="item.history[0].notes" />
                        </div>
                    </div>
                </template>
            </div>
        </div>
    </div>
</template>
