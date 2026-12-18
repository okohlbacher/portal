<script lang="ts">
import {
    DCodingCommaList,
    DCommaList,
    DPatient,
    formatDate,
    formatPeriod,
} from '@dnpm-dip/vue';
import { VCIcon } from '@vuecs/icon';
import type { PropType } from 'vue';
import { defineNuxtComponent } from '#app';
import type { PatientRecord, QuerySession } from '../../../../../domains';
import { diagnosisTypeText } from '../../../../../components/core/patient-record-summary';

export default defineNuxtComponent({
    components: {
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
        return {
            diagnosisTypeText, 
            formatDate, 
            formatPeriod, 
        };
    },
});
</script>
<template>
    <div>
        <DPatient
            class="mb-3"
            :entity="record.patient"
        />

        <h2 class="section-label mb-2">
            Fälle
        </h2>
        <div class="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <template
                v-for="item in record.episodesOfCare"
                :key="item.id"
            >
                <div class="entity-card">
                    <div class="flex flex-wrap -mx-2">
                        <div class="flex-1 basis-0 px-2">
                            <div>
                                <!-- <div><strong><VCIcon name="fa6-solid:calculator" /> TAN</strong> {{ item.ttan }}</div> -->
                                <div>
                                    <strong><VCIcon name="fa6-solid:calendar-days" /> Zeitraum</strong>
                                    {{ formatPeriod(item.period) }}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </template>
        </div>

        <template v-if="record.diagnoses && record.diagnoses.length > 0">
            <h2 class="section-label mb-2">
                Diagnosen
            </h2>
            <div class="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                <template
                    v-for="item in record.diagnoses"
                    :key="item.id"
                >
                    <div class="entity-card">
                        <div>
                            <strong><VCIcon name="fa6-solid:code" /> Diagnose</strong> <span class="font-mono">{{ item.code.code }}</span>
                            <template v-if="item.code.display">
                                – {{ item.code.display }}
                            </template>
                        </div>
                        <div v-if="item.topography">
                            <strong><VCIcon name="fa6-solid:compass" /> Topographie</strong>
                            {{ item.topography.display || item.topography.code }}
                        </div>
                        <template
                            v-for="type in (item.type ? item.type.history.slice(0, 1) : [])"
                            :key="type.date"
                        >
                            <div>
                                <strong><VCIcon name="fa6-solid:tag" /> Typ</strong>
                                {{ diagnosisTypeText(type.value) }}
                                <span class="text-fg-muted">({{ formatDate(type.date) }})</span>
                            </div>
                        </template>
                        <div><strong><VCIcon name="fa6-solid:clock" /> Erfassungsdatum</strong> {{ formatDate(item.recordedOn) }}</div>
                        <div v-if="item.guidelineTreatmentStatus">
                            <strong><VCIcon name="fa6-solid:circle-info" /> Leitlinien-Behandlungsstatus</strong>
                            {{ item.guidelineTreatmentStatus.display || item.guidelineTreatmentStatus.code }}
                        </div>
                        <template
                            v-for="staging in (item.staging ? item.staging.history.slice(0, 1) : [])"
                            :key="staging.date"
                        >
                            <div>
                                <strong><VCIcon name="fa6-solid:layer-group" /> Staging</strong>
                                {{ staging.method.display || staging.method.code }}
                                <span class="text-fg-muted">({{ formatDate(staging.date) }})</span>
                            </div>
                            <div v-if="staging.tnmClassification">
                                <strong><VCIcon name="fa6-solid:ruler" /> TNM</strong> <DCodingCommaList
                                    :items="[
                                        staging.tnmClassification.tumor,
                                        staging.tnmClassification.nodes,
                                        staging.tnmClassification.metastasis,
                                    ]"
                                />
                            </div>
                            <div v-if="staging.otherClassifications">
                                <strong><VCIcon name="fa6-solid:list" /> Weitere Klassifikationen</strong> <DCodingCommaList
                                    :items="staging.otherClassifications"
                                />
                            </div>
                        </template>
                        <template
                            v-for="grading in (item.grading ? item.grading.history.slice(0, 1) : [])"
                            :key="grading.date"
                        >
                            <div>
                                <strong><VCIcon name="fa6-solid:signal" /> Grading</strong> <DCodingCommaList :items="grading.codes" />
                            </div>
                        </template>
                        <div v-if="item.germlineCodes && item.germlineCodes.length > 0">
                            <strong><VCIcon name="fa6-solid:dna" /> Keimbahn-Codes</strong> <DCodingCommaList :items="item.germlineCodes" />
                        </div>
                        <div v-if="item.notes && item.notes.length > 0">
                            <strong><VCIcon name="fa6-solid:note-sticky" /> Notiz</strong> <DCommaList :items="item.notes" />
                        </div>
                    </div>
                </template>
            </div>
        </template>

        <h2 class="section-label mb-2">
            Leitlinien-Therapien
        </h2>
        <p
            v-if="!record.guidelineTherapies || record.guidelineTherapies.length === 0"
            class="mb-4 text-sm text-fg-muted"
        >
            Keine Leitlinien-Therapien übermittelt.
        </p>
        <div
            v-else
            class="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
        >
            <template
                v-for="item in record.guidelineTherapies"
                :key="item.id"
            >
                <div class="entity-card">
                    <div class="flex flex-wrap -mx-2">
                        <div class="flex-1 basis-0 px-2">
                            <div>
                                <strong><VCIcon name="fa6-solid:pills" /> Medikation</strong>
                                <template
                                    v-for="(el, idx) in item.medication"
                                    :key="idx"
                                >
                                    {{ idx > 0 ? ', ' : '' }} {{ el.display || el.code }}
                                </template>
                            </div>
                            <div v-if="item.reason">
                                <strong><VCIcon name="fa6-solid:calculator" /> Grund</strong>
                                {{ item.reason.display || item.reason.type }}
                            </div>
                            <div v-if="item.period">
                                <strong><VCIcon name="fa6-solid:calendar-days" /> Zeitraum</strong>
                                {{ formatPeriod(item.period) }}
                            </div>
                            <div v-if="item.status">
                                <strong><VCIcon name="fa6-solid:circle-check" /> Status</strong>
                                {{ item.status.display || item.status.code }}
                            </div>
                            <div v-if="item.statusReason">
                                <strong><VCIcon name="fa6-solid:circle-info" /> Statusgrund</strong>
                                {{ item.statusReason.display || item.statusReason.code }}
                            </div>
                            <div v-if="item.recordedOn">
                                <strong><VCIcon name="fa6-solid:clock" /> Erfassungsdatum</strong>
                                {{ formatDate(item.recordedOn) }}
                            </div>
                            <div v-if="item.therapyLine">
                                <strong><VCIcon name="fa6-solid:stethoscope" /> Therapielinie</strong>
                                {{ item.therapyLine }}
                            </div>
                            <div v-if="item.intent">
                                <strong><VCIcon name="fa6-solid:bullseye" /> Absicht</strong>
                                {{ item.intent.display || item.intent.code }}
                            </div>
                            <div v-if="item.category">
                                <strong><VCIcon name="fa6-solid:tags" /> Kategorie</strong>
                                {{ item.category.display || item.category.code }}
                            </div>
                            <div v-if="item.recommendationFulfillmentStatus">
                                <strong><VCIcon name="fa6-solid:list-check" /> Empfehlungs-Erfüllung</strong>
                                {{ item.recommendationFulfillmentStatus.display || item.recommendationFulfillmentStatus.code }}
                            </div>
                            <div v-if="item.dosage">
                                <strong><VCIcon name="fa6-solid:syringe" /> Dosierung</strong>
                                {{ item.dosage.display || item.dosage.code }}
                            </div>
                            <div v-if="item.notes">
                                <strong><VCIcon name="fa6-solid:note-sticky" /> Notiz</strong> <DCommaList :items="item.notes" />
                            </div>
                        </div>
                    </div>
                </div>
            </template>
        </div>

        <h2 class="section-label mb-2">
            Leitlinien-Prozeduren
        </h2>
        <p
            v-if="!record.guidelineProcedures || record.guidelineProcedures.length === 0"
            class="mb-4 text-sm text-fg-muted"
        >
            Keine Leitlinien-Prozeduren übermittelt.
        </p>
        <div
            v-else
            class="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
        >
            <template
                v-for="item in record.guidelineProcedures"
                :key="item.id"
            >
                <div class="entity-card">
                    <div v-if="item.reason">
                        <strong><VCIcon name="fa6-solid:calculator" /> Grund</strong>
                        {{ item.reason.display || item.reason.type }}
                    </div>
                    <div><strong><VCIcon name="fa6-solid:code" /> Code</strong> {{ item.code.display }}</div>
                    <div><strong><VCIcon name="fa6-solid:clock" /> Erfassungsdatum</strong> {{ formatDate(item.recordedOn) }}</div>
                    <div v-if="item.period">
                        <strong><VCIcon name="fa6-solid:calendar-days" /> Zeitraum</strong>
                        {{ formatPeriod(item.period) }}
                    </div>
                    <div>
                        <strong><VCIcon name="fa6-solid:circle-check" /> Status</strong>
                        {{ item.status.display || item.status.code }}
                    </div>
                    <div v-if="item.statusReason">
                        <strong><VCIcon name="fa6-solid:circle-info" /> Statusgrund</strong>
                        {{ item.statusReason.display || item.statusReason.code }}
                    </div>
                    <div v-if="item.therapyLine">
                        <strong><VCIcon name="fa6-solid:stethoscope" /> Therapielinie</strong>
                        {{ item.therapyLine }}
                    </div>
                    <div v-if="item.intent">
                        <strong><VCIcon name="fa6-solid:bullseye" /> Absicht</strong>
                        {{ item.intent.display || item.intent.code }}
                    </div>
                    <div>
                        <strong><VCIcon name="fa6-solid:note-sticky" /> Notiz</strong>
                        <div class="flex flex-col">
                            <template
                                v-for="(note, index) in item.notes"
                                :key="index"
                            >
                                <div>
                                    {{ note }}
                                </div>
                            </template>
                        </div>
                    </div>
                </div>
            </template>
        </div>

        <!-- todo maybe visualisation ?? -->
        <h2 class="section-label mb-2">
            ECOG Performance Status
        </h2>
        <p
            v-if="!record.performanceStatus || record.performanceStatus.length === 0"
            class="mb-4 text-sm text-fg-muted"
        >
            Kein ECOG-Status übermittelt.
        </p>
        <div
            v-else
            class="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
        >
            <template
                v-for="item in record.performanceStatus"
                :key="item.id"
            >
                <div class="entity-card">
                    <div><strong><VCIcon name="fa6-solid:code" /> Code</strong> {{ item.value.display || item.value.code }}</div>
                    <div><strong><VCIcon name="fa6-solid:clock" /> Datum</strong> {{ formatDate(item.effectiveDate) }}</div>
                </div>
            </template>
        </div>

        <template v-if="record.familyMemberHistories && record.familyMemberHistories.length > 0">
            <h2 class="section-label mb-2">
                Familienanamnese
            </h2>
            <div class="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                <template
                    v-for="item in record.familyMemberHistories"
                    :key="item.id"
                >
                    <div class="entity-card">
                        <div>
                            <strong><VCIcon name="fa6-solid:people-roof" /> Verwandtschaftsverhältnis</strong>
                            {{ item.relationship.display || item.relationship.code }}
                        </div>
                    </div>
                </template>
            </div>
        </template>
    </div>
</template>
