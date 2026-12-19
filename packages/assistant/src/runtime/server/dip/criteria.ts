import type { ICriterionChip, IQueryCard } from '../../shared/types';
import { ToolError } from '../errors';
import type { IQueryRecord, IToolContext } from '../types';
import { CATALOG_URIS, RD_DIAGNOSIS_URIS, getCatalogEntry } from '../catalog';
import type { CatalogSystem } from '../catalog';
import type {
    ICoding,
    IDisplayCoding,
    IMTBCriteria,
    IMTBGeneCriterion,
    IRDCriteria,
    IRDDiagnosisCriterion,
    IRDVariantCriterion,
    SimplifiedCriteria,
} from './types';

type CatalogContext = Pick<IToolContext, 'dip' | 'useCase'>;

const RECIST_LABELS: Record<string, string> = {
    CR: 'Complete Response',
    PR: 'Partial Response',
    MR: 'Mixed Response',
    SD: 'Stable Disease',
    PD: 'Progressive Disease',
    NA: 'Not Assessable',
};

function nonEmpty(criteria: SimplifiedCriteria): boolean {
    if ('genes' in criteria || 'drugs' in criteria || 'morphologies' in criteria || 'responses' in criteria) {
        const mtb = criteria as IMTBCriteria;

        return Boolean(
            mtb.diagnoses?.length || mtb.morphologies?.length || mtb.genes?.items.length ||
            mtb.drugs?.items.length || mtb.responses?.length,
        );
    }

    const rd = criteria as IRDCriteria;

    return Boolean(rd.diagnoses?.length || rd.hpo?.length || rd.variants?.length);
}

/** Alteration details and the type DIP requires for them; other combinations are silently dropped by DIP. */
const GENE_DETAILS = [
    {
        type: 'SNV', 
        fields: 'proteinChange/dnaChange', 
        present: (item: IMTBGeneCriterion) => Boolean(item.proteinChange || item.dnaChange), 
    },
    {
        type: 'CNV', 
        fields: 'copyNumber', 
        present: (item: IMTBGeneCriterion) => Boolean(item.copyNumber?.length), 
    },
    {
        type: 'Fusion', 
        fields: 'partner', 
        present: (item: IMTBGeneCriterion) => Boolean(item.partner), 
    },
] as const;

export function validateCriteriaShape(useCase: 'mtb' | 'rd', criteria: SimplifiedCriteria): void {
    if (!nonEmpty(criteria)) {
        throw new ToolError(`At least one non-empty ${useCase.toUpperCase()} criterion is required. Add a diagnosis, ${useCase === 'mtb' ? 'morphology, gene alteration, medication, or response' : 'HPO term, or variant'}.`);
    }

    if (useCase === 'mtb') {
        for (const [index, item] of ((criteria as IMTBCriteria).genes?.items ?? []).entries()) {
            const detail = GENE_DETAILS.find((candidate) => candidate.present(item) && item.type !== candidate.type);

            if (detail) {
                throw new ToolError(`Gene item ${index + 1} (${item.gene}) has ${detail.fields}, which DIP only applies with type "${detail.type}" and otherwise drops. Set type "${detail.type}" or remove ${detail.fields}.`);
            }
        }
    }

    if (useCase === 'rd') {
        for (const [index, variant] of ((criteria as IRDCriteria).variants ?? []).entries()) {
            if (!variant.gene && !variant.cDNAChange && !variant.gDNAChange && !variant.proteinChange) {
                throw new ToolError(`Variant ${index + 1} is empty. Add a gene, cDNAChange, gDNAChange, or proteinChange.`);
            }
        }
    }
}

const AMINO_ACIDS: Record<string, string> = {
    A: 'Ala',
    R: 'Arg',
    N: 'Asn',
    D: 'Asp',
    C: 'Cys',
    Q: 'Gln',
    E: 'Glu',
    G: 'Gly',
    H: 'His',
    I: 'Ile',
    L: 'Leu',
    K: 'Lys',
    M: 'Met',
    F: 'Phe',
    P: 'Pro',
    S: 'Ser',
    T: 'Thr',
    W: 'Trp',
    Y: 'Tyr',
    V: 'Val',
    U: 'Sec',
    O: 'Pyl',
};
const THREE_LETTER = new Map([...Object.values(AMINO_ACIDS), 'Ter'].map((code) => [code.toLowerCase(), code]));
const HGVS_TOKEN = /delins|del|ins|dup|fs|ext|[a-z]{3}|[a-z]|\d+|[_*=?()[\];]/iy;

/**
 * Rewrites an HGVS protein change to the form both DIP use cases find by substring:
 * three-letter amino acids, stop codons as `Ter`, no reference sequence, no `p.` and no
 * outer parentheses (`p.g12c`, `p.(G12C)` -> `Gly12Cys`, `p.Q61*` -> `Gln61Ter`; stored
 * values look like `NP_000129.3:p.(Cys587Tyr)`). Without an amino acid the result would
 * be a bare number that matches almost every stored value, so such input is rejected.
 */
export function normaliseProteinChange(value: string): string | undefined {
    let rest = value.trim().replace(/^[a-z]{2}_\d+(?:\.\d+)?:/i, '').replace(/^p\./i, '');

    if (rest.startsWith('(') && rest.endsWith(')')) {
        rest = rest.slice(1, -1);
    }

    const parts: string[] = [];
    let aminoAcids = 0;

    HGVS_TOKEN.lastIndex = 0;

    while (HGVS_TOKEN.lastIndex < rest.length) {
        const token = HGVS_TOKEN.exec(rest)?.[0];

        if (token === undefined) {
            return undefined;
        }

        const lower = token.toLowerCase();

        if (token === '*') {
            parts.push('Ter');
            aminoAcids++;
        } else if (/^(?:delins|del|ins|dup|fs|ext)$/.test(lower) || /^[\d_=?()[\];]+$/.test(token)) {
            parts.push(lower);
        } else if (THREE_LETTER.has(lower)) {
            parts.push(THREE_LETTER.get(lower)!);
            aminoAcids++;
        } else if (token.length === 3) {
            HGVS_TOKEN.lastIndex -= 2;

            const one = AMINO_ACIDS[token[0]!.toUpperCase()];

            if (!one) {
                return undefined;
            }

            parts.push(one);
            aminoAcids++;
        } else if (AMINO_ACIDS[token.toUpperCase()]) {
            parts.push(AMINO_ACIDS[token.toUpperCase()]!);
            aminoAcids++;
        } else {
            return undefined;
        }
    }

    return aminoAcids > 0 && /\d/.test(rest) ? parts.join('') : undefined;
}

function proteinChange(value: string): string {
    const normalised = normaliseProteinChange(value);

    if (!normalised) {
        throw new ToolError(`proteinChange "${value}" is not an HGVS protein change. Use one- or three-letter amino acids such as p.G12C, p.Gly12Cys or p.E746_A750del; stop codons may be written as * or Ter and are submitted as Ter.`);
    }

    return normalised;
}

async function canonicalCode(ctx: CatalogContext, system: CatalogSystem, code: string): Promise<string> {
    const entry = await getCatalogEntry(ctx.dip, system, code);

    if (!entry) {
        throw new ToolError(`Unknown ${system} code "${code}". Call lookup_code with system "${system}" and choose a listed code.`);
    }

    return entry.code;
}

async function canonicalCodes(ctx: CatalogContext, system: CatalogSystem, codes: string[]): Promise<string[]> {
    const result: string[] = [];

    for (const code of codes) {
        result.push(await canonicalCode(ctx, system, code));
    }

    return result;
}

/**
 * Validates every code against its catalog and returns the criteria to submit:
 * codes replaced by their catalog spelling (`c34` -> `C34`, `558` -> `ORPHA:558`)
 * and protein changes normalised. Cards and statements are built from the result.
 */
export async function canonicaliseCriteria(ctx: CatalogContext, criteria: SimplifiedCriteria): Promise<SimplifiedCriteria> {
    if (ctx.useCase === 'mtb') {
        const mtb = criteria as IMTBCriteria;
        const items: IMTBGeneCriterion[] = [];

        for (const item of mtb.genes?.items ?? []) {
            items.push({
                ...item,
                gene: await canonicalCode(ctx, 'hgnc', item.gene),
                ...(item.partner ? { partner: await canonicalCode(ctx, 'hgnc', item.partner) } : {}),
                ...(item.proteinChange ? { proteinChange: proteinChange(item.proteinChange) } : {}),
            });
        }

        return {
            ...mtb,
            ...(mtb.diagnoses ? { diagnoses: await canonicalCodes(ctx, 'icd10gm', mtb.diagnoses) } : {}),
            ...(mtb.morphologies ? { morphologies: await canonicalCodes(ctx, 'icdo3m', mtb.morphologies) } : {}),
            ...(mtb.genes ? { genes: { ...mtb.genes, items } } : {}),
            ...(mtb.drugs ? { drugs: { ...mtb.drugs, items: await canonicalCodes(ctx, 'atc', mtb.drugs.items) } } : {}),
        };
    }

    const rd = criteria as IRDCriteria;
    const diagnoses: IRDDiagnosisCriterion[] = [];
    const variants: IRDVariantCriterion[] = [];

    for (const diagnosis of rd.diagnoses ?? []) {
        diagnoses.push({ ...diagnosis, code: await canonicalCode(ctx, diagnosis.system, diagnosis.code) });
    }

    for (const variant of rd.variants ?? []) {
        variants.push({
            ...variant,
            ...(variant.gene ? { gene: await canonicalCode(ctx, 'hgnc', variant.gene) } : {}),
            ...(variant.proteinChange ? { proteinChange: proteinChange(variant.proteinChange) } : {}),
        });
    }

    return {
        ...rd,
        ...(rd.diagnoses ? { diagnoses } : {}),
        ...(rd.hpo ? { hpo: await canonicalCodes(ctx, 'hpo', rd.hpo) } : {}),
        ...(rd.variants ? { variants } : {}),
    };
}

export function translateCriteria(useCase: 'mtb' | 'rd', criteria: SimplifiedCriteria): Record<string, unknown> {
    if (useCase === 'rd') {
        const rd = criteria as IRDCriteria;

        return {
            ...(rd.diagnoses?.length ? { diagnoses: rd.diagnoses.map(({ system, code }) => ({ code, system: RD_DIAGNOSIS_URIS[system] })) } : {}),
            ...(rd.hpo?.length ? { hpoTerms: rd.hpo.map((code) => ({ code })) } : {}),
            ...(rd.variants?.length ? {
                variants: rd.variants.map((variant) => ({
                    ...(variant.gene ? { gene: { code: variant.gene } } : {}),
                    ...(variant.cDNAChange ? { cDNAChange: variant.cDNAChange } : {}),
                    ...(variant.gDNAChange ? { gDNAChange: variant.gDNAChange } : {}),
                    ...(variant.proteinChange ? { proteinChange: variant.proteinChange } : {}),
                })),
            } : {}),
        };
    }

    const mtb = criteria as IMTBCriteria;

    return {
        ...(mtb.diagnoses?.length ? { tumorEntities: mtb.diagnoses.map((code) => ({ code, system: CATALOG_URIS.icd10gm })) } : {}),
        ...(mtb.morphologies?.length ? { tumorMorphologies: mtb.morphologies.map((code) => ({ code, system: CATALOG_URIS.icdo3m })) } : {}),
        ...(mtb.genes?.items.length ? {
            geneAlterations: {
                operator: mtb.genes.operator,
                items: mtb.genes.items.map((item) => ({
                    gene: { code: item.gene, system: CATALOG_URIS.hgnc },
                    ...(item.type ? {
                        alteration: {
                            ...(item.type === 'SNV' ? {
                                ...(item.proteinChange ? { proteinChange: item.proteinChange } : {}),
                                ...(item.dnaChange ? { dnaChange: item.dnaChange } : {}),
                            } : {}),
                            ...(item.type === 'CNV' && item.copyNumber?.length ? { copyNumberType: item.copyNumber.map((code) => ({ code })) } : {}),
                            ...(item.type === 'Fusion' && item.partner ? { partner: { code: item.partner, system: CATALOG_URIS.hgnc } } : {}),
                            type: item.type,
                        },
                    } : {}),
                    ...(item.supporting === undefined ? {} : { supporting: item.supporting }),
                })),
            },
        } : {}),
        ...(mtb.drugs?.items.length ? {
            medication: {
                operator: mtb.drugs.operator,
                items: mtb.drugs.items.map((code) => ({ code, system: CATALOG_URIS.atc })),
                ...(mtb.drugs.usage?.length ? { usage: mtb.drugs.usage.map((code) => ({ code })) } : {}),
            },
        } : {}),
        ...(mtb.responses?.length ? { responses: mtb.responses.map((code) => ({ code })) } : {}),
    };
}

export function findMissingEchoDisplay(criteria: Record<string, unknown> | undefined): string | undefined {
    if (!criteria) {
        return undefined;
    }

    const visit = (value: unknown): string | undefined => {
        if (Array.isArray(value)) {
            for (const item of value) {
                const missing = visit(item);

                if (missing) {
                    return missing;
                }
            }

            return undefined;
        }

        if (!value || typeof value !== 'object') {
            return undefined;
        }

        const record = value as Record<string, unknown>;

        if (typeof record.code === 'string' && typeof record.display !== 'string') {
            return record.code;
        }

        for (const nested of Object.values(record)) {
            const missing = visit(nested);

            if (missing) {
                return missing;
            }
        }

        return undefined;
    };

    return visit(criteria);
}

function echoDisplays(criteria: Record<string, unknown> | undefined): Map<string, string> {
    const result = new Map<string, string>();
    const visit = (value: unknown) => {
        if (Array.isArray(value)) {
            value.forEach(visit);
        } else if (value && typeof value === 'object') {
            const record = value as Record<string, unknown>;

            if (typeof record.code === 'string' && typeof record.display === 'string') {
                result.set(record.code, record.display);
            }

            Object.values(record).forEach(visit);
        }
    };

    visit(criteria);

    return result;
}

async function display(ctx: IToolContext, system: CatalogSystem, code: string, echoed: Map<string, string>): Promise<IDisplayCoding> {
    const known = echoed.get(code) ?? (await getCatalogEntry(ctx.dip, system, code))?.display ?? code;

    return { code, display: known };
}

export async function criteriaWithDisplays(
    ctx: IToolContext,
    criteria: SimplifiedCriteria,
    echo?: Record<string, unknown>,
): Promise<unknown> {
    const displays = echoDisplays(echo);

    if (ctx.useCase === 'rd') {
        const rd = criteria as IRDCriteria;

        return {
            ...(rd.diagnoses?.length ? {
                diagnoses: await Promise.all(rd.diagnoses.map(async (item) => ({
                    ...item,
                    ...(await display(ctx, item.system, item.code, displays)),
                }))),
            } : {}),
            ...(rd.hpo?.length ? { hpo: await Promise.all(rd.hpo.map((code) => display(ctx, 'hpo', code, displays))) } : {}),
            ...(rd.variants?.length ? {
                variants: await Promise.all(rd.variants.map(async (variant) => ({
                    ...variant,
                    ...(variant.gene ? { gene: await display(ctx, 'hgnc', variant.gene, displays) } : {}),
                }))),
            } : {}),
        };
    }

    const mtb = criteria as IMTBCriteria;

    return {
        ...(mtb.diagnoses?.length ? { diagnoses: await Promise.all(mtb.diagnoses.map((code) => display(ctx, 'icd10gm', code, displays))) } : {}),
        ...(mtb.morphologies?.length ? { morphologies: await Promise.all(mtb.morphologies.map((code) => display(ctx, 'icdo3m', code, displays))) } : {}),
        ...(mtb.genes?.items.length ? {
            genes: {
                operator: mtb.genes.operator,
                items: await Promise.all(mtb.genes.items.map(async (item) => ({
                    ...item,
                    gene: await display(ctx, 'hgnc', item.gene, displays),
                    ...(item.partner ? { partner: await display(ctx, 'hgnc', item.partner, displays) } : {}),
                }))),
            },
        } : {}),
        ...(mtb.drugs?.items.length ? {
            drugs: {
                ...mtb.drugs,
                items: await Promise.all(mtb.drugs.items.map((code) => display(ctx, 'atc', code, displays))),
            },
        } : {}),
        ...(mtb.responses?.length ? { responses: mtb.responses.map((code) => ({ code, display: displays.get(code) ?? RECIST_LABELS[code] })) } : {}),
    };
}

function codingText(coding: IDisplayCoding): string {
    return `${coding.code} ${coding.display}`;
}

function chipsForMTB(criteria: any): ICriterionChip[] {
    const chips: ICriterionChip[] = [];

    if (criteria.diagnoses?.length) {
        chips.push({ label: 'Diagnose', values: criteria.diagnoses.map(codingText) });
    }

    if (criteria.morphologies?.length) {
        chips.push({ label: 'Morphologie', values: criteria.morphologies.map(codingText) });
    }

    if (criteria.genes?.items.length) {
        chips.push({
            label: 'Genveränderung',
            operator: criteria.genes.operator,
            values: criteria.genes.items.map((item: any) => [
                codingText(item.gene), 
                item.type, 
                item.proteinChange, 
                item.dnaChange, 
                item.copyNumber?.join('/'),
                item.partner ? `Partner ${codingText(item.partner)}` : undefined, 
                item.supporting ? 'unterstützend' : undefined,
            ].filter(Boolean).join(' ')),
        });
    }

    if (criteria.drugs?.items.length) {
        chips.push({
            label: 'Medikation',
            operator: criteria.drugs.operator,
            values: criteria.drugs.items.map((item: IDisplayCoding) => `${codingText(item)}${criteria.drugs.usage?.length ? ` (${criteria.drugs.usage.join('/')})` : ''}`),
        });
    }

    if (criteria.responses?.length) {
        chips.push({ label: 'Therapieansprechen', values: criteria.responses.map(codingText) });
    }

    return chips;
}

function chipsForRD(criteria: any): ICriterionChip[] {
    const chips: ICriterionChip[] = [];

    if (criteria.diagnoses?.length) {
        chips.push({ label: 'Diagnose', values: criteria.diagnoses.map(codingText) });
    }

    if (criteria.hpo?.length) {
        chips.push({ label: 'HPO-Merkmal', values: criteria.hpo.map(codingText) });
    }

    if (criteria.variants?.length) {
        chips.push({
            label: 'Variante',
            values: criteria.variants.map((variant: any) => [
                variant.gene ? codingText(variant.gene) : undefined, 
                variant.cDNAChange, 
                variant.gDNAChange, 
                variant.proteinChange,
            ].filter(Boolean).join(' ')),
        });
    }

    return chips;
}

const OPERATOR_TEXT = { and: ' UND ', or: ' ODER ' } as const;
const USAGE_TEXT = { recommended: 'empfohlen', used: 'verabreicht' } as const;
const RD_DIAGNOSIS_SCOPE: Record<string, string> = {
    orpha: ' (inkl. Unterbegriffe und zugeordneter ICD-10-GM-Kodes)',
    icd10gm: ' (inkl. Unterkodes und zugeordneter Orphanet-Begriffe)',
};

/** Joins alternatives or conjuncts; more than one is parenthesised because the parts themselves are joined with UND. */
function group(items: string[], operator: 'and' | 'or'): string {
    const joined = items.join(OPERATOR_TEXT[operator]);

    return items.length > 1 ? `(${joined})` : joined;
}

function geneStatement(item: any): string {
    const details = [item.proteinChange, item.dnaChange, item.copyNumber?.join('/'), item.partner?.display].filter(Boolean).join(' ');
    const supporting = item.supporting ? ' (als stützende Variante einer Therapieempfehlung)' : '';

    return `${item.type ? `${item.type} in` : 'Genveränderung in'} ${item.gene.display}${details ? ` ${details}` : ''}${supporting}`;
}

function statementPrefix(useCase: 'mtb' | 'rd', criteria: any): string {
    const parts: string[] = [];

    if (useCase === 'mtb') {
        if (criteria.diagnoses?.length) {
            parts.push(`Diagnose ${criteria.diagnoses.map((item: IDisplayCoding) => item.code).join(' ODER ')} (inkl. Unterkodes)`);
        }

        if (criteria.morphologies?.length) {
            parts.push(`Morphologie ${criteria.morphologies.map((item: IDisplayCoding) => item.code).join(' ODER ')}`);
        }

        if (criteria.genes?.items.length) {
            parts.push(group(criteria.genes.items.map(geneStatement), criteria.genes.operator));
        }

        if (criteria.drugs?.items.length) {
            const usage = criteria.drugs.usage?.length ?
                ` (${criteria.drugs.usage.map((code: keyof typeof USAGE_TEXT) => USAGE_TEXT[code]).join(' und ')})` :
                '';

            parts.push(`Medikation ${criteria.drugs.items.map((item: IDisplayCoding) => item.display).join(OPERATOR_TEXT[criteria.drugs.operator as 'and' | 'or'])}${usage}`);
        }

        if (criteria.responses?.length) {
            parts.push(`Therapieansprechen ${criteria.responses.map((item: IDisplayCoding) => item.code).join(' ODER ')}`);
        }
    } else {
        if (criteria.diagnoses?.length) {
            parts.push(`Diagnose ${criteria.diagnoses.map((item: IRDDiagnosisCriterion) => `${item.code}${RD_DIAGNOSIS_SCOPE[item.system] ?? ''}`).join(' ODER ')}`);
        }

        if (criteria.hpo?.length) {
            parts.push(`HPO-Merkmal ${criteria.hpo.map((item: IDisplayCoding) => item.code).join(' ODER ')}`);
        }

        if (criteria.variants?.length) {
            parts.push(group(
                criteria.variants.map((variant: any) => `Variante ${[variant.gene?.display, variant.cDNAChange, variant.gDNAChange, variant.proteinChange].filter(Boolean).join(' ')}`),
                'or',
            ));
        }
    }

    return parts.join(' UND ');
}

function hasVariantText(useCase: 'mtb' | 'rd', criteria: any): boolean {
    if (useCase === 'mtb') {
        return (criteria.genes?.items ?? []).some((item: any) => item.proteinChange || item.dnaChange);
    }

    return (criteria.variants ?? []).some((variant: any) => variant.cDNAChange || variant.gDNAChange || variant.proteinChange);
}

const numberFormat = new Intl.NumberFormat('de-DE');

export function populationStatement(useCase: 'mtb' | 'rd', criteria: any, count: number, total?: number): string {
    const prefix = statementPrefix(useCase, criteria);
    const unit = useCase === 'mtb' ? 'Patienten' : 'Fälle';
    const numbers = total === undefined ? numberFormat.format(count) : `${numberFormat.format(count)} von ${numberFormat.format(total)} ${unit}`;
    const spelling = count === 0 && hasVariantText(useCase, criteria) ?
        ' (dass es keine Treffer gibt, kann auch an einer abweichenden Schreibweise der Variante liegen)' :
        '';

    return `${prefix}: ${numbers}${total === undefined ? ` ${unit} (Standortgesamtzahl unbekannt)` : ''}${spelling}`;
}

export function createQueryCard(record: IQueryRecord, criteria: any, expiresAfter: number): IQueryCard {
    let url = '';

    if (record.queryId) {
        url = record.useCase === 'mtb' ? `/mtb/query/${record.queryId}/summary` : `/rd/query/${record.queryId}`;
    }

    return {
        useCase: record.useCase,
        handle: record.handle,
        queryId: record.queryId,
        statement: populationStatement(record.useCase, criteria, record.count, record.total),
        criteria: record.useCase === 'mtb' ? chipsForMTB(criteria) : chipsForRD(criteria),
        count: record.count,
        total: record.total,
        url,
        expiresAt: new Date(Date.now() + expiresAfter * 1000).toISOString(),
    };
}

export function isCoding(value: unknown): value is ICoding {
    return Boolean(value && typeof value === 'object' && typeof (value as ICoding).code === 'string');
}
