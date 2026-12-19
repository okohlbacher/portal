import type { Coding } from '@dnpm-dip/http-kit';
import { germanDisplay } from '@dnpm-dip/vue';
import type {
    NGSReportCNV,
    NGSReportSNV,
    PatientRecord,
    SomaticNGSReport,
} from '../../domains';

type Diagnosis = NonNullable<PatientRecord['diagnoses']>[number];

const DIAGNOSIS_TYPES: Record<string, string> = {
    main: 'Hauptdiagnose',
    secondary: 'Nebendiagnose',
    metachronous: 'Metachrone Diagnose',
    reclassification: 'Reklassifikation',
};

const CNV_TYPES: Record<string, string> = {
    'high-level-gain': 'Amplifikation',
    'low-level-gain': 'Zugewinn',
    loss: 'Verlust',
};

export function diagnosisTypeText(value: Coding): string {
    return DIAGNOSIS_TYPES[value.code] ?? value.display ?? value.code;
}

function codingText(value?: Coding): string {
    return value ? value.display || value.code : '';
}

export function findMainDiagnosis(record: PatientRecord): Diagnosis | undefined {
    const diagnoses = record.diagnoses ?? [];

    return diagnoses.find((item) => item.type?.history?.[0]?.value.code === 'main') ?? diagnoses[0];
}

function snvText(item: NGSReportSNV): string {
    return [codingText(item.gene), item.proteinChange || item.dnaChange].filter(Boolean).join(' ');
}

function cnvTexts(item: NGSReportCNV): string[] {
    const type = CNV_TYPES[item.type?.code] ?? codingText(item.type);

    return (item.reportedAffectedGenes ?? []).map((gene) => [codingText(gene), type].filter(Boolean).join(' '));
}

function fusionText(item: { fusionPartner5prime: { gene: Coding }, fusionPartner3prime: { gene: Coding } }): string {
    return `${codingText(item.fusionPartner5prime.gene)}::${codingText(item.fusionPartner3prime.gene)}`;
}

function sortedReports(record: PatientRecord): SomaticNGSReport[] {
    return [...(record.ngsReports ?? [])].sort((a, b) => (b.issuedOn ?? '').localeCompare(a.issuedOn ?? ''));
}

type Finding = { id: string, text: string };

/** Reported alterations of all NGS reports with their ids, newest report first: fusions, then SNVs, then CNVs. */
function findingItems(record: PatientRecord): Finding[] {
    const output: Finding[] = [];

    for (const report of sortedReports(record)) {
        const { results } = report;

        if (!results) {
            continue;
        }

        output.push(
            ...(results.dnaFusions ?? []).map((item) => ({ id: item.id, text: fusionText(item) })),
            ...(results.rnaFusions ?? []).map((item) => ({ id: item.id, text: fusionText(item) })),
            ...(results.simpleVariants ?? []).map((item) => ({ id: item.id, text: snvText(item) })),
            ...(results.copyNumberVariants ?? []).flatMap((item) => cnvTexts(item).map((text) => ({ id: item.id, text }))),
        );
    }

    return output.filter((item) => !!item.text);
}

function priorityRank(value?: Coding): number {
    const rank = Number.parseInt(value?.code ?? '', 10);

    return Number.isNaN(rank) ? Number.MAX_SAFE_INTEGER : rank;
}

/**
 * Variant ids the latest care plan's recommendations rest on ("Stützende molekulare Alterationen"),
 * highest recommendation priority first.
 */
export function supportingVariantIds(record: PatientRecord): string[] {
    const latest = [...(record.carePlans ?? [])].sort((a, b) => (b.issuedOn ?? '').localeCompare(a.issuedOn ?? ''))
        .find((plan) => plan.medicationRecommendations?.length ||
            plan.studyEnrollmentRecommendations?.length ||
            plan.procedureRecommendations?.length);

    if (!latest) {
        return [];
    }

    const recommendations = [
        ...(latest.medicationRecommendations ?? []),
        ...(latest.studyEnrollmentRecommendations ?? []),
        ...(latest.procedureRecommendations ?? []),
    ].map((item, index) => ({ item, index }))
        .sort((a, b) => priorityRank(a.item.priority) - priorityRank(b.item.priority) || a.index - b.index);

    const ids = recommendations.flatMap(({ item }) => (item.supportingVariants ?? []).map((variant) => variant.variant?.id))
        .filter((id): id is string => !!id);

    return [...new Set(ids)];
}

/**
 * Reported alterations of all NGS reports, most relevant first: the variants the latest
 * recommendations rest on (in recommendation priority), then the rest in report order
 * (newest report first; fusions, SNVs, CNVs).
 */
export function collectFindings(record: PatientRecord): string[] {
    const items = findingItems(record);
    const supporting = supportingVariantIds(record);
    const rank = (item: Finding) => {
        const index = supporting.indexOf(item.id);

        return index === -1 ? supporting.length : index;
    };
    const ordered = items.map((item, index) => ({ item, index }))
        .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
        .map(({ item }) => item.text);

    return [...new Set(ordered)];
}

/** Number of leading findings in `collectFindings` that the latest recommendations rest on. */
export function countSupportingFindings(record: PatientRecord): number {
    const supporting = new Set(supportingVariantIds(record));

    return new Set(findingItems(record).filter((item) => supporting.has(item.id)).map((item) => item.text)).size;
}

const TMB_INTERPRETATIONS: Record<string, string> = {
    low: 'niedrig',
    intermediate: 'mittel',
    high: 'hoch',
};

/**
 * TMB of the newest report that has one, with the record's own interpretation (`TMB 6,9 Mut/Mb (mittel)`).
 * A value of 0 without an interpretation usually means "not determined", so it is left out.
 */
export function tmbText(record: PatientRecord): string | undefined {
    const tmb = sortedReports(record).find((report) => report.results?.tmb)?.results.tmb;

    if (!tmb || typeof tmb.value?.value !== 'number') {
        return undefined;
    }

    const interpretationText = tmb.interpretation ?
        TMB_INTERPRETATIONS[tmb.interpretation.code] ?? codingText(tmb.interpretation).toLocaleLowerCase('de-DE') :
        '';

    if (tmb.value.value <= 0 && !interpretationText) {
        return undefined;
    }

    const value = tmb.value.value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    const unit = ` ${tmb.value.unit ? germanDisplay(tmb.value.unit) : 'Mut/Mb'}`;
    const interpretation = interpretationText ? ` (${interpretationText})` : '';

    return `TMB ${value}${unit}${interpretation}`;
}

export function lastBoardDecision(record: PatientRecord): string | undefined {
    return (record.carePlans ?? [])
        .map((item) => item.issuedOn)
        .filter(Boolean)
        .sort()
        .at(-1);
}

type PatientRecordSummary = {
    diagnosis?: string,
    /** Supporting findings first (`supportingFindings` of them), then the others. */
    findings: string[],
    /** How many of `findings` (from the start) the latest recommendations rest on. */
    supportingFindings: number,
    moreFindings: number,
    tmb?: string,
    lastBoardDecision?: string
};

export function summarizePatientRecord(record: PatientRecord, maxFindings = 4): PatientRecordSummary {
    const diagnosis = findMainDiagnosis(record);
    const findings = collectFindings(record);

    return {
        diagnosis: diagnosis ? [diagnosis.code.code, diagnosis.code.display].filter(Boolean).join(' ') : undefined,
        findings: findings.slice(0, maxFindings),
        supportingFindings: Math.min(countSupportingFindings(record), maxFindings),
        moreFindings: Math.max(0, findings.length - maxFindings),
        tmb: tmbText(record),
        lastBoardDecision: lastBoardDecision(record),
    };
}

/** Counts per NGS section, for the section headers. */
export function ngsCounts(report: SomaticNGSReport) {
    const { results } = report;

    return {
        snv: results?.simpleVariants?.length ?? 0,
        cnv: results?.copyNumberVariants?.length ?? 0,
        dnaFusions: results?.dnaFusions?.length ?? 0,
        rnaFusions: results?.rnaFusions?.length ?? 0,
        rnaSeqs: results?.rnaSeqs?.length ?? 0,
    };
}
