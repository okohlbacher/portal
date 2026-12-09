<script setup lang="ts">
import { mtbSimilaritySummarySchema } from '../../../domains/similarity/schemas';
import { DFact } from '@dnpm-dip/vue';
import { computed } from 'vue';

const props = withDefaults(defineProps<{
    summary : unknown,
    candidate? : unknown,
    variant? : 'compact' | 'full' | 'compare' | 'criterion',
    modality? : string
}>(), { variant: 'full' });
const patient = computed(() => {
    const parsed = mtbSimilaritySummarySchema.safeParse(props.summary);

    return parsed.success ? parsed.data : null;
});
const candidatePatient = computed(() => {
    const parsed = mtbSimilaritySummarySchema.safeParse(props.candidate);

    return parsed.success ? parsed.data : null;
});
const evidence = computed(() => {
    const level = patient.value?.lastRecommendation?.levelOfEvidence;

    return level === 'undefined' ? null : level;
});
function summaryFields(summary : unknown) : Array<[string, string | number | null | undefined]> {
    const parsed = mtbSimilaritySummarySchema.safeParse(summary);
    const p = parsed.success ? parsed.data : null;

    if (!p) {
        return [];
    }

    return [
        ['Alter bei Diagnose', p.ageYears === null ? null : `${p.ageYears} Jahre`],
        ['Geschlecht', (p.sex.display || p.sex.code)],
        ['Vitalstatus', (p.vitalStatus.display || p.vitalStatus.code)],
        ['Standort', p.managingSite],
        ['Hauptdiagnose', p.mainDiagnosis ? `${p.mainDiagnosis.code} · ${p.mainDiagnosis.display}` : null],
        ['Letzte Empfehlung', p.lastRecommendation ? `${p.lastRecommendation.issuedOn} · ${p.lastRecommendation.medications.map((m) => m.display).join(', ')}` : null],
        ['Evidenzgrad', p.lastRecommendation?.levelOfEvidence === 'undefined' ? '' : p.lastRecommendation?.levelOfEvidence],
        ['Bestes Ansprechen', p.bestResponse ? `${p.bestResponse.response.code} · ${p.bestResponse.date}` : null],
    ];
}
const fields = computed(() => summaryFields(props.summary));
const candidateFields = computed(() => summaryFields(props.candidate));
const compact = computed(() => {
    const p = patient.value;

    if (!p) {
        return '';
    }

    const values = [];

    if (p.mainDiagnosis) {
        values.push(p.mainDiagnosis.code);
    }

    if (p.bestResponse) {
        const response = p.bestResponse.response.code || p.bestResponse.response.display;

        values.push(`Bestes Ansprechen: ${response}${p.bestResponse.date ? ` (${p.bestResponse.date})` : ''}`);
    }

    values.push((p.vitalStatus.display || p.vitalStatus.code).toLocaleLowerCase('de-DE'));

    const recommendation = p.lastRecommendation;

    if (recommendation) {
        const medications = recommendation.medications.map((medication) => medication.display).join(', ');
        const grade = evidence.value ? ` (${evidence.value})` : '';

        values.push(`Empfehlung: ${medications}${grade}`);
    }

    if (p.ageYears !== null) {
        values.push(`${p.ageYears} J.`);
    }

    values.push((p.sex.display || p.sex.code).toLocaleLowerCase('de-DE'));

    if (p.managingSite) {
        values.push(p.managingSite);
    }

    return values.join(' · ');
});
const criterion = computed(() => {
    const p = patient.value;

    if (!p) {
        return '';
    }

    if (props.modality === 'entity') {
        return p.mainDiagnosis ? `${p.mainDiagnosis.code} ${p.mainDiagnosis.display}` : '';
    }

    if (props.modality === 'therapy') {
        const recommendation = p.lastRecommendation;
        const response = p.bestResponse ? `bestes Ansprechen ${p.bestResponse.response.code || p.bestResponse.response.display}` : null;

        return [
            recommendation ? `Empfehlung ${recommendation.medications.map((m) => m.display).join(', ')}${evidence.value ? ` (${evidence.value})` : ''}` : null,
            response,
        ].filter(Boolean).join(' · ') || 'keine Empfehlung';
    }

    if (props.modality === 'clinical') {
        return [
            p.ageYears === null ? null : `${p.ageYears} J.`,
            (p.sex.display || p.sex.code).toLocaleLowerCase('de-DE'),
            (p.vitalStatus.display || p.vitalStatus.code).toLocaleLowerCase('de-DE'),
            p.managingSite,
        ].filter(Boolean).join(', ');
    }

    return '';
});
function parts(value : string | number) {
    return String(value).split(/(\S+ \(\d{4}-\d{2}(?:-\d{2})?\)|\(?\d{4}-\d{2}(?:-\d{2})?\)?)/g).map((text) => ({
        text,
        date: /\d{4}-\d{2}(?:-\d{2})?\)?$/.test(text),
    }));
}
</script>
<template>
    <div
        v-if="variant === 'compare'"
        role="rowgroup"
        class="contents"
    >
        <div
            v-for="([label, value], index) in fields"
            :key="label"
            role="row"
            class="col-span-full grid grid-cols-subgrid gap-y-1 py-1"
        >
            <span
                role="rowheader"
                class="col-span-2 text-xs font-medium text-fg-muted sm:col-span-1"
            ><span
                v-if="value != null && value !== '' && value === candidateFields[index]?.[1]"
                class="text-fg-muted"
            ><span aria-hidden="true">= </span><span class="sr-only">gleich </span></span>{{ label }}</span>
            <span
                role="cell"
                class="text-sm font-light"
                :title="label === 'Bestes Ansprechen' ? patient?.bestResponse?.response.display : undefined"
            ><template
                v-for="(part, partIndex) in parts(value ?? '–')"
                :key="partIndex"
            ><span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span></template></span>
            <span
                role="cell"
                class="text-sm font-light"
                :title="label === 'Bestes Ansprechen' ? candidatePatient?.bestResponse?.response.display : undefined"
            ><template
                v-for="(part, partIndex) in parts(candidateFields[index]?.[1] ?? '–')"
                :key="partIndex"
            ><span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span></template></span>
        </div>
    </div>
    <span
        v-else-if="variant === 'criterion'"
        :data-filled="criterion ? '' : undefined"
    >{{ criterion }}</span>
    <div
        v-else-if="patient"
        role="group"
        aria-label="Patientenzusammenfassung"
        class="min-w-0 text-sm font-light"
    >
        <p
            v-if="variant === 'compact'"
            class="line-clamp-2 text-sm font-light sm:line-clamp-none sm:truncate"
            :title="[compact, ...fields.filter(([, value]) => value != null && value !== '').map(([label, value]) => `${label}: ${value}`),
                     patient.bestResponse?.response.display].filter(Boolean).join(' · ')"
        >
            <template
                v-for="(part, partIndex) in parts(compact)"
                :key="partIndex"
            >
                <span
                    v-if="part.date"
                    class="inline-block whitespace-nowrap"
                >{{ part.text }}</span><template v-else>
                    {{ part.text }}
                </template>
            </template>
        </p>
        <div
            v-else
            class="entity-card grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-4"
        >
            <DFact
                v-for="[label, value] in fields"
                :key="label"
                :label="label"
                :title="label === 'Bestes Ansprechen' ? patient.bestResponse?.response.display : undefined"
            >
                <template
                    v-for="(part, partIndex) in parts(value ?? '–')"
                    :key="partIndex"
                >
                    <span :class="{ 'whitespace-nowrap': part.date }">{{ part.text }}</span>
                </template>
            </DFact>
        </div>
    </div>
    <p v-else>
        Zusammenfassung nicht verfügbar
    </p>
</template>
