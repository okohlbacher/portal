import { acmgDisplay, germanDisplay } from '@dnpm-dip/vue';
import type { Coding } from '@dnpm-dip/http-kit';
import type { PatientRecord, Variant } from '../../domains';

const VERIFICATION_STATUS: Record<string, string> = {
    solved: 'gelöst',
    'partially-solved': 'teilweise gelöst',
    unclear: 'unklar',
    unsolved: 'ungelöst',
};

/** German verification status of a diagnosis (`solved` → `gelöst`). */
export function verificationStatusText(value?: Coding): string | undefined {
    if (!value) {
        return undefined;
    }

    return VERIFICATION_STATUS[value.code] ?? germanDisplay(value.display || value.code);
}

function acmgRank(variant: Variant): number {
    const rank = Number.parseInt(variant.acmgClass?.code ?? '', 10);

    return Number.isNaN(rank) ? 0 : rank;
}

/** Genes of all reported variants, highest ACMG class first, each with its class (`FBN1 (pathogen)`). */
export function collectGenes(record: PatientRecord): string[] {
    const variants = (record.ngsReports ?? []).flatMap((report) => [
        ...(report.results?.smallVariants ?? []),
        ...(report.results?.copyNumberVariants ?? []),
        ...(report.results?.structuralVariants ?? []),
    ] as Variant[]);
    const ordered = variants.map((variant, index) => ({ variant, index }))
        .sort((a, b) => acmgRank(b.variant) - acmgRank(a.variant) || a.index - b.index);
    const seen = new Set<string>();
    const output: string[] = [];

    for (const { variant } of ordered) {
        const acmg = acmgDisplay(variant.acmgClass, true);

        for (const gene of variant.genes ?? []) {
            const name = gene.display || gene.code;

            if (name && !seen.has(name)) {
                seen.add(name);
                output.push(acmg ? `${name} (${acmg})` : name);
            }
        }
    }

    return output;
}

export function lastBoardDecision(record: PatientRecord): string | undefined {
    return (record.carePlans ?? []).map((item) => item.issuedOn).filter(Boolean).sort().at(-1);
}

type RDPatientRecordSummary = {
    diagnosis?: string,
    status?: string,
    genes: string[],
    moreGenes: number,
    lastBoardDecision?: string
};

export function summarizePatientRecord(record: PatientRecord, maxGenes = 3): RDPatientRecordSummary {
    const diagnosis = [...(record.diagnoses ?? [])].sort((a, b) => (b.recordedOn ?? '').localeCompare(a.recordedOn ?? ''))[0];
    const code = diagnosis?.codes?.[0];
    const genes = collectGenes(record);

    return {
        diagnosis: code ? [code.code, code.display].filter(Boolean).join(' ') : undefined,
        status: verificationStatusText(diagnosis?.verificationStatus),
        genes: genes.slice(0, maxGenes),
        moreGenes: Math.max(0, genes.length - maxGenes),
        lastBoardDecision: lastBoardDecision(record),
    };
}
