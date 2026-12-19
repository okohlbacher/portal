import { z } from 'zod';

const optionalString = z.string().min(1).nullish();
const operator = z.enum(['and', 'or']);
const MAX_ITEMS = 20;
const codes = z.array(z.string().min(1)).max(MAX_ITEMS);
/** HGVS-like text: no spaces or prose, as it ends up in card statements and later prompts. */
const variantText = z.string().trim().min(1).max(80).regex(/^[\w.:()[\];>*=?+-]+$/, 'Expected HGVS notation without spaces').nullish();
const proteinChange = variantText.describe([
    'HGVS protein change with one- or three-letter amino acids: p.G12C, p.Gly12Cys, G12C or p.(Cys587Tyr); p. and parentheses are optional.',
    'Matched as a substring, so p.G12 matches every G12 change.',
].join(' '));

export const mtbCriteriaSchema = z.object({
    diagnoses: codes.nullish().describe('ICD-10-GM codes such as C34; descendants are included.'),
    morphologies: codes.nullish().describe('ICD-O-3 morphology codes including the behaviour digit, such as 8140/3.'),
    genes: z.object({
        operator,
        items: z.array(z.object({
            gene: z.string().min(1).describe('HGNC id, for example HGNC:6407.'),
            type: z.enum(['SNV', 'CNV', 'Fusion']).nullish(),
            proteinChange: proteinChange.describe(`Requires type SNV. ${proteinChange.description}`),
            dnaChange: variantText.describe('Requires type SNV. HGVS DNA change such as c.34G>T, matched as a case-insensitive substring.'),
            copyNumber: z.array(z.enum(['low-level-gain', 'high-level-gain', 'loss'])).max(3).nullish().describe('Requires type CNV.'),
            partner: optionalString.describe('Requires type Fusion. HGNC id of the fusion partner.'),
            supporting: z.boolean().nullish(),
        }).strict()).min(1).max(MAX_ITEMS),
    }).strict().nullish(),
    drugs: z.object({
        operator,
        items: codes.min(1).describe('ATC codes; group codes include their substances.'),
        usage: z.array(z.enum(['recommended', 'used'])).max(2).nullish(),
    }).strict().nullish(),
    responses: z.array(z.enum(['CR', 'PR', 'MR', 'SD', 'PD', 'NA'])).max(6).nullish(),
}).strict();

export const rdCriteriaSchema = z.object({
    diagnoses: z.array(z.object({
        system: z.enum(['orpha', 'icd10gm', 'alphaid']),
        code: z.string().min(1),
    }).strict()).max(MAX_ITEMS).nullish().describe([
        'ORPHA and ICD-10-GM codes expand to all descendants and to mapped codes of the other system',
        '(ORPHA:558 also matches Loeys-Dietz cases coded Q87.4), so the count is a search population, not an exact prevalence.',
        'Alpha-ID-SE codes match exactly.',
    ].join(' ')),
    hpo: codes.nullish().describe('HPO codes such as HP:0001166; descendants are included.'),
    variants: z.array(z.object({
        gene: optionalString.describe('HGNC id.'),
        cDNAChange: variantText.describe('HGVS cDNA change such as c.7871A>G, matched as a case-insensitive substring.'),
        gDNAChange: variantText.describe('HGVS genomic change such as g.48415716T>C, matched as a case-insensitive substring.'),
        proteinChange,
    }).strict()).max(MAX_ITEMS).nullish().describe('Variants combine with OR; fields inside one variant combine with AND.'),
}).strict();

export const describeDataSchema = z.object({}).strict();

export const lookupCodeSchema = z.object({
    system: z.enum(['icd10gm', 'icdo3m', 'hgnc', 'atc', 'hpo', 'orpha', 'alphaid']),
    terms: z.array(z.string().trim().min(1)).min(1).max(5),
    limit: z.number().int().min(1).max(10).nullish().describe('Maximum candidates per term; defaults to 8.'),
}).strict();

export const runQuerySchema = z.object({
    // The loop checks arguments against this union before run_query runs and would only report
    // "Invalid input". On failure the raw value passes through, so run_query can report the issues
    // of the use case's own schema. `ctx` is undefined while zod renders the JSON schema.
    criteria: z.union([mtbCriteriaSchema, rdCriteriaSchema]).catch((ctx) => ctx?.input as z.infer<typeof mtbCriteriaSchema>),
}).strict();

const osSurvival = z.object({
    type: z.literal('os'),
    grouping: z.enum(['none', 'tumor-entity', 'treatment-obtained']),
}).strict();
const pfsSurvival = z.object({
    type: z.literal('pfs'),
    grouping: z.literal('therapy'),
}).strict();

export const getViewSchema = z.object({
    handle: z.string().regex(/^q[1-9]\d*$/),
    view: z.enum(['demographics', 'tumor-diagnostics', 'medication', 'gene-alterations', 'therapy-responses', 'survival-statistics', 'diagnostics']),
    part: z.string().min(1).nullish().describe([
        'Distribution within the view. Defaults: demographics=gender (gender, age, site);',
        'tumor-diagnostics=entities (entities, morphologies); medication=recommendations (recommendations, therapies);',
        'gene-alterations=alterations; therapy-responses=responses; survival-statistics=median; RD diagnostics=diagnoses (diagnoses, hpo).',
    ].join(' ')),
    survival: z.union([osSurvival, pfsSurvival]).nullish().describe('Only for survival-statistics. Valid pairs: os+none/tumor-entity/treatment-obtained, pfs+therapy.'),
}).strict();

export const cannotAnswerSchema = z.object({
    reason: z.string().min(1),
    suggestion: z.string().min(1).nullish(),
}).strict();

export const findPatientSchema = z.object({ id: z.string().trim().min(1).max(256).describe('Pseudonym, its first 8 or more characters, or the 6-character short code shown in the portal, exactly as the user wrote it.') }).strict();

const patientHandle = z.string().regex(/^p\d{1,4}$/).describe('Handle of a patient returned by find_patient or find_similar_patients in this conversation, e.g. p1.');

export const patientRecordSchema = z.object({ patient: patientHandle }).strict();

export const similarPatientsSchema = z.object({
    patient: patientHandle,
    limit: z.number().int().min(1).max(20).nullish().describe('Number of similar patients, default 10.'),
}).strict();

export function removeNulls<T>(value: T): T {
    if (Array.isArray(value)) {
        return value.map((item) => removeNulls(item)) as T;
    }

    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
                .filter(([, nested]) => nested !== null)
                .map(([key, nested]) => [key, removeNulls(nested)]),
        ) as T;
    }

    return value;
}
