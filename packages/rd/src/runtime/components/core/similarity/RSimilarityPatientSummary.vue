<script setup lang="ts">
import { rdSimilaritySummarySchema } from '../../../domains/similarity/schemas';
import { DFact } from '@dnpm-dip/vue';
import { computed } from 'vue';

const props = withDefaults(defineProps<{
    summary : unknown,
    candidate? : unknown,
    variant? : 'compact' | 'full' | 'compare' | 'criterion',
    modality? : string,
    matched? : string[]
}>(), { variant: 'full' });
const diagnosisSystems = {
    ORPHANET: 'Orphanet',
    ICD10GM: 'ICD-10-GM',
    ALPHA_ID_SE: 'Alpha-ID-SE',
};
const patient = computed(() => {
    const parsed = rdSimilaritySummarySchema.safeParse(props.summary);

    return parsed.success ? parsed.data : null;
});
function summaryFields(summary : unknown) : Array<[string, string | null | undefined]> {
    const parsed = rdSimilaritySummarySchema.safeParse(summary);

    if (!parsed.success) {
        return [];
    }

    const p = parsed.data;

    return [
        ['Altersgruppe', p.ageBand],
        ['Geschlecht', p.sex.display || p.sex.code],
        ['Vitalstatus', p.vitalStatus.display || p.vitalStatus.code],
        ['Standort', p.managingSite],
        ['Diagnosen', p.diagnoses?.map((d) => `${diagnosisSystems[d.system]}: ${d.code} – ${d.display}`).join(', ') || null],
        ['Verifikationsstatus', p.verificationStatus?.display || p.verificationStatus?.code],
        ['Gene', p.genes?.join(', ') || null],
    ];
}
const fields = computed(() => summaryFields(props.summary));
const candidateFields = computed(() => summaryFields(props.candidate));
const compact = computed(() => {
    const p = patient.value;

    if (!p) {
        return '';
    }

    const diagnosis = p.diagnoses?.find((d) => d.system === 'ORPHANET') ?? p.diagnoses?.[0];
    const values = [];

    if (diagnosis) {
        const code = diagnosis.system === 'ORPHANET' && !diagnosis.code.startsWith('ORPHA:') ?
            `ORPHA:${diagnosis.code}` : diagnosis.code;

        values.push(`${code} ${diagnosis.display}`);
    }

    if (p.verificationStatus) {
        values.push(p.verificationStatus.display || p.verificationStatus.code);
    }

    if (p.genes?.length) {
        values.push(`Gene: ${p.genes.join(', ')}`);
    }

    if (p.ageBand) {
        values.push(p.ageBand);
    }

    values.push((p.sex.display || p.sex.code).toLocaleLowerCase('de-DE'));
    values.push((p.vitalStatus.display || p.vitalStatus.code).toLocaleLowerCase('de-DE'));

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

    if (props.modality === 'diagnosis') {
        const diagnosis = p.diagnoses?.find((d) => d.system === 'ORPHANET') ?? p.diagnoses?.[0];

        return [
            diagnosis ? `${diagnosis.display} (${diagnosis.code})` : null,
            p.verificationStatus ? (p.verificationStatus.display || p.verificationStatus.code) : null,
        ].filter(Boolean).join(' · ');
    }

    if (props.modality === 'genotype') {
        const others = (p.genes ?? []).filter((gene) => !props.matched?.includes(gene));

        return others.length ? `${props.matched?.length ? 'weitere Gene' : 'Gene'}: ${others.join(', ')}` : '';
    }

    if (props.modality === 'clinical') {
        return [
            p.ageBand ? `${p.ageBand} J.` : null,
            (p.sex.display || p.sex.code).toLocaleLowerCase('de-DE'),
            (p.vitalStatus.display || p.vitalStatus.code).toLocaleLowerCase('de-DE'),
            p.managingSite,
        ].filter(Boolean).join(', ');
    }

    return '';
});
function parts(value : string) {
    return value.split(/(\S+ \(\d{4}-\d{2}(?:-\d{2})?\)|\(?\d{4}-\d{2}(?:-\d{2})?\)?)/g).map((text) => ({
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
            >{{ label }}</span>
            <span
                role="cell"
                class="text-sm font-light"
            >{{ value ?? '–' }}</span>
            <span
                role="cell"
                class="text-sm font-light"
            >{{ candidateFields[index]?.[1] ?? '–' }}</span>
            <span
                role="cell"
                class="col-span-2 text-xs font-normal text-fg-muted sm:col-span-1"
            ><template v-if="value != null && value === candidateFields[index]?.[1]"><span aria-hidden="true">= </span>gleich</template></span>
        </div>
    </div>
    <span
        v-else-if="variant === 'criterion'"
        :data-filled="criterion ? '' : undefined"
    >{{ criterion }}</span>
    <div
        v-else-if="patient"
        role="group"
        class="min-w-0 text-sm font-light"
        aria-label="Patientenzusammenfassung"
    >
        <p
            v-if="variant === 'compact'"
            class="line-clamp-2 text-sm font-light sm:line-clamp-none sm:truncate"
            :title="[compact, patient.diagnoses?.map((d) =>
                `${diagnosisSystems[d.system]}: ${d.code} – ${d.display}`).join(', ')].filter(Boolean).join(' · ')"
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
            <DFact label="Altersgruppe">
                {{ patient.ageBand ?? '–' }}
            </DFact>
            <DFact label="Geschlecht">
                {{ patient.sex.display || patient.sex.code }}
            </DFact>
            <DFact label="Vitalstatus">
                {{ patient.vitalStatus.display || patient.vitalStatus.code }}
            </DFact>
            <DFact label="Standort">
                {{ patient.managingSite ?? '–' }}
            </DFact>
            <DFact label="Diagnosen">
                <ul v-if="patient.diagnoses?.length">
                    <li
                        v-for="diagnosis in patient.diagnoses"
                        :key="`${diagnosis.system}:${diagnosis.code}`"
                    >
                        {{ diagnosisSystems[diagnosis.system] }}: {{ diagnosis.code }} – {{ diagnosis.display }}
                    </li>
                </ul>
                <span v-else>–</span>
            </DFact>
            <DFact label="Verifikationsstatus">
                {{ patient.verificationStatus ? (patient.verificationStatus.display || patient.verificationStatus.code) : '–' }}
            </DFact>
            <DFact label="Gene">
                {{ patient.genes?.join(', ') || '–' }}
            </DFact>
        </div>
    </div>
    <p
        v-else
        class="text-fg-muted"
    >
        Zusammenfassung nicht verfügbar
    </p>
</template>
