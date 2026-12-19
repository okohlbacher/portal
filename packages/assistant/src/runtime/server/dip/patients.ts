import type { UseCase } from '../../shared/types';

/* Compact, model-facing summaries of single patient records (care mode only). Field names follow mtb-model and rd-model. */

type Json = Record<string, any>;
type Counts = Record<string, number>;

/** Upper bound for the UTF-8 size of a record summary's JSON, below the loop's 8192-byte tool result cap. */
export const RECORD_SUMMARY_MAX_BYTES = 7000;

const MAX_NOTE = 150;
const REDACTED = '[entfernt]';
const MIN_ID_LENGTH = 4;

interface ILimits {
    /** NGS reports. */
    reports: number;
    carePlans: number;
    /** Entries of each variant list of one report. */
    variants: number;
    /** Free-text notes of one diagnosis or care plan. */
    notes: number;
    /** HPO terms. */
    terms: number;
    /** Every other list. */
    items: number;
}

/** Tried in order until the summary fits RECORD_SUMMARY_MAX_BYTES. */
const LEVELS: ILimits[] = [
    {
        reports: 3,
        carePlans: 3,
        variants: 15,
        notes: 5,
        terms: 40,
        items: 20,
    },
    {
        reports: 3,
        carePlans: 3,
        variants: 10,
        notes: 1,
        terms: 40,
        items: 20,
    },
    {
        reports: 2,
        carePlans: 2,
        variants: 10,
        notes: 1,
        terms: 30,
        items: 15,
    },
    {
        reports: 2,
        carePlans: 2,
        variants: 5,
        notes: 0,
        terms: 20,
        items: 10,
    },
    {
        reports: 1,
        carePlans: 1,
        variants: 5,
        notes: 0,
        terms: 20,
        items: 10,
    },
    {
        reports: 1,
        carePlans: 1,
        variants: 3,
        notes: 0,
        terms: 10,
        items: 5,
    },
];

interface IScope {
    limits: ILimits;
    /** Entries left out, summed over the whole summary by list name. */
    omitted: Counts;
    redact: (text: string) => string;
    /** Ids of variants that a board recommendation cites. */
    supporting: Set<string>;
    /** MTB therapy id to the therapy's current entry, to name the therapy of a response. */
    therapies: Map<string, Json>;
}

// ClinVar display texts of mtb-model Variants.scala. Variants are kept in rank order: cited by a recommendation,
// then ClinVar or ACMG class from pathogenic down (unclassified after class 3), then CNV type or RD significance.
const CLINVAR: Record<string, string> = {
    1: 'Benign',
    2: 'Likely benign',
    3: 'Uncertain significance',
    4: 'Likely pathogenic',
    5: 'Pathogenic',
};
const CLASS_RANK: Record<string, number> = {
    5: 0,
    4: 1,
    3: 2,
    2: 4,
    1: 5,
};
const CNV_RANK: Record<string, number> = {
    'high-level-gain': 0,
    loss: 0,
    'low-level-gain': 1,
};
const SIGNIFICANCE_RANK: Record<string, number> = {
    primary: 0,
    candidate: 1,
    incidental: 2,
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const IS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/g;

// Note tokens: a run of non-space characters, split into leading punctuation, body and trailing punctuation.
const TOKEN = /\S+/gu;
const WRAPPED = /^([([{"'„“‚‘«»]*)(.*?)([)\]}"'“”‘’».,;:!?…]*)$/su;
const HAS_DIGIT = /\p{Nd}/u;
/** Capitals only, 8 or more: shaped like a pseudonym without digits. */
const CAPITALS = /^[\p{Lu}_-]{8,}$/u;
const NUMBER = '[<>≤≥~±+-]?\\d{1,4}(?:[.,]\\d{1,3})?';
const SMALL_NUMBER = '[<>≤≥~±+-]?\\d{1,3}(?:[.,]\\d{1,3})?';
/** Tokens with digits that notes keep: numbers up to 4 integer digits, ranges, `03/2025` and dates. */
const PLAIN = new RegExp(`^(?:${NUMBER}%?|${SMALL_NUMBER}[-–]${SMALL_NUMBER}%?|\\d{1,2}/\\d{1,4}|\\d{1,2}\\.\\d{1,2}\\.(?:\\d{2}|\\d{4})|\\d{4}-\\d{2}(?:-\\d{2})?)$`, 'u');

// Crockford base32: no I, L, O, U. Same as the gateway's PatientDirectory.shortId.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const encoder = new TextEncoder();

/** 6-character short code of a pseudonym: FNV-1a (32 bit) over the lower-cased UTF-8 bytes, folded to 30 bits. */
export function shortId(pseudonym: string): string {
    let hash = 0x811c9dc5;

    for (const byte of encoder.encode(pseudonym.toLowerCase())) {
        hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
    }

    const bits = (hash ^ (hash >>> 30)) & 0x3fffffff;
    let code = '';

    for (let shift = 25; shift >= 0; shift -= 5) {
        code += ALPHABET[(bits >>> shift) & 31];
    }

    return code;
}

/** `display (code)`, or the code alone. */
export function coding(value: Json | undefined | null): string | undefined {
    if (!value || typeof value !== 'object') {
        return undefined;
    }

    if (value.display && value.code && value.display !== value.code) {
        return `${value.display} (${value.code})`;
    }

    return value.display ?? value.code;
}

/** Display text alone (sex, vital status), or the code. */
export function label(value: Json | string | undefined | null): string | undefined {
    return value && typeof value === 'object' ? value.display ?? value.code : value ?? undefined;
}

/** Drops null, undefined, empty arrays and empty objects, so absent sections cost no tokens. */
export function prune<T>(value: T): T {
    if (Array.isArray(value)) {
        return value.map(prune).filter((item) => item !== undefined) as T;
    }

    if (value && typeof value === 'object') {
        const out: Json = {};

        for (const [key, item] of Object.entries(value)) {
            const pruned = prune(item);

            if (pruned === undefined || pruned === null || (Array.isArray(pruned) && pruned.length === 0) ||
                (typeof pruned === 'object' && !Array.isArray(pruned) && Object.keys(pruned).length === 0)) {
                continue;
            }

            out[key] = pruned;
        }

        return out as T;
    }

    return value;
}

function bytes(value: unknown): number {
    return encoder.encode(JSON.stringify(value)).length;
}

function asArray(value: unknown): Json[] {
    return Array.isArray(value) ? value : [];
}

function num(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function str(value: unknown): string | undefined {
    if (typeof value === 'string') {
        return value || undefined;
    }

    return value && typeof value === 'object' ? (value as Json).display ?? (value as Json).code : undefined;
}

function dateOf(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function count(counts: Counts | undefined, key: string, n: number): void {
    if (counts && n > 0) {
        counts[key] = (counts[key] ?? 0) + n;
    }
}

/**
 * Maps the first `max` items and counts the others as omitted under `key`, summary-wide and in `local`
 * (the entry that holds the list).
 */
function take(scope: IScope, key: string, items: Json[], max: number, map: (item: Json) => unknown, local?: Counts): unknown[] {
    count(scope.omitted, key, items.length - max);
    count(local, key, items.length - max);

    return items.slice(0, max).map(map).filter((item) => item !== undefined && item !== null && item !== '');
}

/** Newest first by an ISO date; undated items last, ties in record order. */
function newestFirst(items: unknown, date: (item: Json) => unknown): Json[] {
    return [...asArray(items)].sort((a, b) => {
        const left = dateOf(date(a));
        const right = dateOf(date(b));

        if (left === right) {
            return 0;
        }

        return left < right ? 1 : -1;
    });
}

/** Stable sort by a tuple of ranks, lowest first. */
function ranked(items: Json[], rank: (item: Json) => number[]): Json[] {
    return items
        .map((item) => ({ item, key: rank(item) }))
        .sort((a, b) => {
            for (let i = 0; i < a.key.length; i++) {
                const diff = (a.key[i] ?? 0) - (b.key[i] ?? 0);

                if (diff !== 0) {
                    return diff;
                }
            }

            return 0;
        })
        .map(({ item }) => item);
}

function entryDate(entry: Json | undefined): string {
    return dateOf(entry?.date ?? entry?.recordedOn);
}

/** The History entry with the greatest `date` (else `recordedOn`); the first one on a tie, like the backend's History.latestBy. */
function latest(history: unknown): Json | undefined {
    let best: Json | undefined;

    for (const item of asArray((history as Json | undefined)?.history)) {
        if (!best || entryDate(item) > entryDate(best)) {
            best = item;
        }
    }

    return best;
}

/** The latest entry of a History, or the value itself when the record has no History wrapper. */
function current(value: Json): Json {
    return latest(value) ?? value;
}

/** RegExp.escape, which the TypeScript lib of this package does not declare yet. */
function escapeRegExp(text: string): string {
    // eslint-disable-next-line unicorn/prefer-regexp-escape
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectIds(value: unknown, ids: Set<string>): Set<string> {
    if (Array.isArray(value)) {
        value.forEach((item) => collectIds(item, ids));
    } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
            if (key === 'id' && (typeof item === 'string' || typeof item === 'number')) {
                const id = String(item).trim();

                if (id.length >= MIN_ID_LENGTH && !IS_UUID.test(id)) {
                    ids.add(id);
                }
            } else {
                collectIds(item, ids);
            }
        }
    }

    return ids;
}

function splitToken(token: string): [lead: string, body: string, tail: string] {
    const [, lead = '', body = '', tail = ''] = WRAPPED.exec(token) ?? [];

    return [lead, body, tail];
}

/** Lower-cased tokens of the record's own `code` and `display` values (genes, variants, ICD, ATC and HPO codes). */
function collectTerms(value: unknown, terms: Set<string>): Set<string> {
    if (Array.isArray(value)) {
        value.forEach((item) => collectTerms(item, terms));
    } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
            if ((key === 'code' || key === 'display') && typeof item === 'string') {
                for (const token of item.match(TOKEN) ?? []) {
                    terms.add(splitToken(token)[1].toLowerCase());
                }
            } else {
                collectTerms(item, terms);
            }
        }
    }

    return terms;
}

/** A token with digits that is not a plain number or date, or a run of 8 or more capitals. */
function isIdLike(body: string): boolean {
    return HAS_DIGIT.test(body) ? !PLAIN.test(body) : CAPITALS.test(body);
}

/**
 * Removes the pseudonym (the record's and the one it was read by), every id of the record, UUIDs and
 * e-mail addresses, then every id-like token (see isIdLike) unless the record's codes or displays name it,
 * so that other patients' pseudonyms and case numbers do not reach the model. Names stay.
 */
function createRedactor(record: Json, lookup?: string): (text: string) => string {
    const pseudonyms = [record.patient?.id, lookup]
        .filter((id): id is string => typeof id === 'string' && id.trim() !== '')
        .map((id) => id.trim())
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp);
    const ids = [...collectIds(record, new Set())]
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp);
    const known = ids.length > 0 ?
        new RegExp(`(?<![\\p{L}\\p{N}])(?:${ids.join('|')})(?![\\p{L}\\p{N}])`, 'giu') :
        undefined;
    const own = pseudonyms.length > 0 ? new RegExp(pseudonyms.join('|'), 'gi') : undefined;
    const terms = collectTerms(record, new Set());

    return (text) => {
        let out = own ? text.replace(own, REDACTED) : text;

        if (known) {
            out = out.replace(known, REDACTED);
        }

        return out
            .replace(UUID, REDACTED)
            .replace(EMAIL, REDACTED)
            .replace(TOKEN, (token) => {
                const [lead, body, tail] = splitToken(token);

                return isIdLike(body) && !terms.has(body.toLowerCase()) ? `${lead}${REDACTED}${tail}` : token;
            });
    };
}

function note(scope: IScope, text: unknown): string | undefined {
    if (typeof text !== 'string') {
        return undefined;
    }

    const clean = scope.redact(text).replace(/\s+/g, ' ').trim();

    if (!clean) {
        return undefined;
    }

    return clean.length > MAX_NOTE ? `${clean.slice(0, MAX_NOTE - 1).trimEnd()}…` : clean;
}

function notes(scope: IScope, items: unknown, local?: Counts): unknown[] {
    const texts = asArray(items).filter((item: unknown) => typeof item === 'string' && item.trim() !== '');

    return take(scope, 'notesUntrusted', texts, scope.limits.notes, (text) => note(scope, text), local);
}

/** Ids of the variants that a recommendation of any care plan cites. */
function supportingVariants(value: unknown, ids: Set<string>): Set<string> {
    if (Array.isArray(value)) {
        value.forEach((item) => supportingVariants(item, ids));
    } else if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
            if (key === 'supportingVariants') {
                asArray(item).forEach((ref) => {
                    if (typeof ref?.variant?.id === 'string') {
                        ids.add(ref.variant.id);
                    }
                });
            } else {
                supportingVariants(item, ids);
            }
        }
    }

    return ids;
}

function therapyIndex(record: Json): Map<string, Json> {
    const index = new Map<string, Json>();

    for (const therapy of asArray(record.guidelineTherapies)) {
        if (typeof therapy.id === 'string') {
            index.set(therapy.id, therapy);
        }
    }

    for (const history of asArray(record.systemicTherapies)) {
        const therapy = current(history);

        for (const entry of [...asArray(history.history), therapy]) {
            if (typeof entry?.id === 'string') {
                index.set(entry.id, therapy);
            }
        }
    }

    return index;
}

function period(value: Json | undefined): Json | undefined {
    return value && typeof value === 'object' ? { start: str(value.start), end: str(value.end) } : undefined;
}

function therapyStart(therapy: Json): unknown {
    return therapy.period?.start ?? therapy.recordedOn;
}

function drugs(medication: unknown): string | undefined {
    return asArray(medication).map((item) => coding(item)).filter(Boolean).join(' + ') || undefined;
}

function geneName(gene: Json | undefined): string | undefined {
    return gene?.display ?? gene?.code;
}

function geneNames(genes: unknown): string | undefined {
    return asArray(genes).map(geneName).filter(Boolean).join('/') || undefined;
}

/** Study references as `display (registry id)`; UUID-shaped ids are left out. */
function studies(refs: unknown): string | undefined {
    return asArray(refs).map((ref) => {
        const id = typeof ref.id === 'string' && !IS_UUID.test(ref.id) ? ref.id : undefined;

        return ref.display && id && ref.display !== id ? `${ref.display} (${id})` : ref.display ?? id;
    }).filter(Boolean).join(', ') || undefined;
}

function priority(item: Json): number {
    return Number.parseInt(item.priority?.code, 10) || 99;
}

function patientFacts(patient: Json | undefined) {
    return {
        sex: label(patient?.gender),
        age: patient?.age?.value,
        vitalStatus: label(patient?.vitalStatus),
        dateOfDeath: patient?.dateOfDeath,
    };
}

function therapy(t: Json) {
    return {
        line: num(t.therapyLine),
        drugs: drugs(t.medication),
        status: coding(t.status),
        statusReason: coding(t.statusReason),
        period: period(t.period),
    };
}

function isMain(diagnosis: Json): boolean {
    return latest(diagnosis.type)?.value?.code === 'main';
}

function mtbDiagnosis(scope: IScope, d: Json) {
    const local: Counts = {};
    const staging = latest(d.staging);
    const tnm = staging?.tnmClassification;

    return {
        code: coding(d.code),
        main: isMain(d) || undefined,
        recordedOn: d.recordedOn,
        topography: coding(d.topography),
        germlineCodes: take(scope, 'germlineCodes', asArray(d.germlineCodes), scope.limits.items, coding, local),
        grading: asArray(latest(d.grading)?.codes).map(str).filter(Boolean).join(', ') || undefined,
        staging: staging ?
            {
                date: staging.date,
                method: str(staging.method),
                tnm: tnm ?
                    {
                        tumor: tnm.tumor?.code ?? tnm.tumor?.display,
                        nodes: tnm.nodes?.code ?? tnm.nodes?.display,
                        metastasis: tnm.metastasis?.code ?? tnm.metastasis?.display,
                    } :
                    undefined,
                other: asArray(staging.otherClassifications).map(str).filter(Boolean).join(', ') || undefined,
            } :
            undefined,
        guidelineTreatmentStatus: coding(d.guidelineTreatmentStatus),
        notesUntrusted: notes(scope, d.notes, local),
        omitted: local,
    };
}

function protein(p: Json) {
    return {
        protein: geneName(p.protein),
        value: coding(p.value),
        tpsScore: num(p.tpsScore),
        cpsScore: num(p.cpsScore),
        icScore: coding(p.icScore),
        tcScore: coding(p.tcScore),
    };
}

function snv(v: Json) {
    const { interpretation } = v;

    return {
        gene: geneName(v.gene),
        change: str(v.proteinChange) ?? str(v.dnaChange),
        vaf: num(v.allelicFrequency?.value ?? v.allelicFrequency),
        clinVar: interpretation ? interpretation.display ?? CLINVAR[interpretation.code] ?? interpretation.code : undefined,
    };
}

function fusion(item: Json): string {
    const five = item.fusionPartner5prime?.gene ?? item.fusionPartner5pr?.gene;
    const three = item.fusionPartner3prime?.gene ?? item.fusionPartner3pr?.gene;

    return [geneName(five), geneName(three)].filter(Boolean).join('::') || 'fusion';
}

function mtbNgsReport(scope: IScope, r: Json) {
    const results = r.results ?? {};
    const local: Counts = {};
    const { items, variants } = scope.limits;
    const cited = (v: Json) => (scope.supporting.has(v.id) ? 0 : 1);
    const tmb = num(results.tmb?.value?.value ?? results.tmb?.value);

    return {
        issuedOn: r.issuedOn,
        type: coding(r.type),
        tmb: results.tmb ?
            {
                value: tmb,
                unit: tmb === undefined ? undefined : 'mut/Mb',
                interpretation: coding(results.tmb.interpretation),
            } :
            undefined,
        hrdScore: results.hrdScore ? { value: num(results.hrdScore.value), interpretation: coding(results.hrdScore.interpretation) } : undefined,
        brcaness: num(results.brcaness?.value),
        snv: take(scope, 'snv', ranked(asArray(results.simpleVariants), (v) => [
            cited(v),
            CLASS_RANK[v.interpretation?.code] ?? 3,
            -(num(v.allelicFrequency?.value ?? v.allelicFrequency) ?? 0),
        ]), variants, snv, local),
        cnv: take(scope, 'cnv', ranked(asArray(results.copyNumberVariants), (v) => [cited(v), CNV_RANK[v.type?.code] ?? 2]), variants, (v) => {
            const genes = asArray(v.reportedAffectedGenes);

            count(scope.omitted, 'cnvGenes', genes.length - items);
            count(local, 'cnvGenes', genes.length - items);

            return {
                genes: geneNames(genes.slice(0, items)),
                type: coding(v.type),
                copyNumber: num(v.totalCopyNumber),
            };
        }, local),
        fusions: take(scope, 'fusions', ranked([...asArray(results.dnaFusions), ...asArray(results.rnaFusions)], (v) => [cited(v)]), variants, fusion, local),
        omitted: local,
    };
}

function mtbCarePlan(scope: IScope, c: Json) {
    const local: Counts = {};
    const { items } = scope.limits;

    return {
        issuedOn: c.issuedOn,
        board: coding(c.boardType),
        recommendationsMissingReason: coding(c.recommendationsMissingReason),
        noSequencingPerformedReason: coding(c.noSequencingPerformedReason),
        medications: take(scope, 'medications', ranked(asArray(c.medicationRecommendations), (m) => [priority(m)]), items, (m) => ({
            priority: m.priority?.code,
            drugs: drugs(m.medication),
            evidence: m.levelOfEvidence?.grading?.code,
            variants: take(scope, 'supportingVariants', asArray(m.supportingVariants), items, (v) => v.display ?? geneName(v.gene), local),
        }), local),
        studies: take(scope, 'studies', ranked(asArray(c.studyEnrollmentRecommendations), (s) => [priority(s)]), items, (s) => studies(s.study), local),
        procedures: take(scope, 'procedures', ranked(asArray(c.procedureRecommendations), (p) => [priority(p)]), items, (p) => coding(p.code), local),
        geneticCounseling: c.geneticCounselingRecommendation ? coding(c.geneticCounselingRecommendation.reason) ?? true : undefined,
        histologyReevaluation: asArray(c.histologyReevaluationRequests).length > 0 || undefined,
        rebiopsy: asArray(c.rebiopsyRequests).length > 0 || undefined,
        notesUntrusted: notes(scope, c.notes, local),
        omitted: local,
    };
}

function mtbSummary(record: Json, scope: IScope) {
    const { limits } = scope;
    const diagnoses = newestFirst(record.diagnoses, (d) => d.recordedOn).sort((a, b) => Number(isMain(b)) - Number(isMain(a)));

    return {
        demographics: patientFacts(record.patient),
        diagnoses: take(scope, 'diagnoses', diagnoses, limits.items, (d) => mtbDiagnosis(scope, d)),
        performanceStatus: take(scope, 'performanceStatus', newestFirst(record.performanceStatus, (p) => p.effectiveDate), limits.items, (p) => ({
            date: p.effectiveDate,
            value: coding(p.value),
        })),
        histology: take(scope, 'histology', newestFirst(record.histologyReports, (h) => h.issuedOn), limits.items, (h) => ({
            issuedOn: h.issuedOn,
            morphology: coding(h.results?.tumorMorphology?.value),
            tumorCellContent: num(h.results?.tumorCellContent?.value),
        })),
        ihc: take(scope, 'ihc', newestFirst(record.ihcReports, (r) => r.issuedOn), limits.items, (r) => {
            const local: Counts = {};

            return {
                issuedOn: r.issuedOn,
                proteins: take(scope, 'proteins', asArray(r.results?.proteinExpression), limits.items, protein, local),
                msiMmr: take(scope, 'msiMmr', asArray(r.results?.msiMmr), limits.items, protein, local),
                omitted: local,
            };
        }),
        msi: take(scope, 'msi', asArray(record.msiFindings), limits.items, (m) => ({
            interpretation: coding(m.interpretation),
            value: num(m.value?.value ?? m.value),
            method: coding(m.method),
        })),
        ngs: take(scope, 'ngs', newestFirst(record.ngsReports, (r) => r.issuedOn), limits.reports, (r) => mtbNgsReport(scope, r)),
        carePlans: take(scope, 'carePlans', newestFirst(record.carePlans, (c) => c.issuedOn), limits.carePlans, (c) => mtbCarePlan(scope, c)),
        guidelineTherapies: take(scope, 'guidelineTherapies', newestFirst(record.guidelineTherapies, therapyStart), limits.items, therapy),
        systemicTherapies: take(scope, 'systemicTherapies', newestFirst(asArray(record.systemicTherapies).map(current), therapyStart), limits.items, therapy),
        responses: take(scope, 'responses', newestFirst(record.responses, (r) => r.effectiveDate), limits.items, (r) => {
            const treated = scope.therapies.get(r.therapy?.id);

            return {
                date: r.effectiveDate,
                value: coding(r.value),
                method: coding(r.method),
                therapy: treated ?
                    {
                        line: num(treated.therapyLine),
                        drugs: drugs(treated.medication),
                        period: period(treated.period),
                    } :
                    undefined,
            };
        }),
        studyInclusions: take(scope, 'studyInclusions', newestFirst(asArray(record.studyInclusions).map(current), therapyStart), limits.items, (s) => ({
            study: studies(s.study),
            status: coding(s.status),
            statusReason: coding(s.statusReason),
            period: period(s.period),
            recordedOn: s.period ? undefined : s.recordedOn,
            drugs: drugs(s.medication),
        })),
        followUps: take(scope, 'followUps', newestFirst(record.followUps, (f) => f.date), limits.items, (f) => str(f.date)),
    };
}

function rdVariant(v: Json) {
    return {
        genes: geneNames(v.genes),
        type: v.type?.code,
        cDNA: str(v.cDNAChange),
        protein: str(v.proteinChange),
        acmgClass: v.acmgClass?.code,
        zygosity: v.zygosity?.code,
        significance: v.significance?.code,
        inheritance: v.modeOfInheritance?.code,
    };
}

function rdNgsReport(scope: IScope, r: Json) {
    const results = r.results ?? {};
    const local: Counts = {};
    const { variants } = scope.limits;
    const order = (items: unknown) => ranked(asArray(items), (v) => [
        scope.supporting.has(v.id) ? 0 : 1,
        CLASS_RANK[v.acmgClass?.code] ?? 3,
        SIGNIFICANCE_RANK[v.significance?.code] ?? 1,
    ]);

    return {
        issuedOn: r.issuedOn,
        type: coding(r.type),
        conclusion: coding(r.conclusion),
        smallVariants: take(scope, 'smallVariants', order(results.smallVariants), variants, rdVariant, local),
        copyNumberVariants: take(scope, 'copyNumberVariants', order(results.copyNumberVariants), variants, rdVariant, local),
        structuralVariants: take(scope, 'structuralVariants', order(results.structuralVariants), variants, rdVariant, local),
        omitted: local,
    };
}

function rdCarePlan(scope: IScope, c: Json) {
    const local: Counts = {};
    const { items } = scope.limits;

    return {
        issuedOn: c.issuedOn,
        board: coding(c.boardType),
        noSequencingPerformedReason: coding(c.noSequencingPerformedReason),
        therapyRecommendations: take(scope, 'therapyRecommendations', asArray(c.therapyRecommendations), items, (t) => ({
            category: coding(t.category),
            type: coding(t.type),
            drugs: drugs(t.medication),
        }), local),
        studies: take(scope, 'studies', asArray(c.studyEnrollmentRecommendations), items, (s) => studies(s.study), local),
        clinicalManagement: coding(c.clinicalManagementRecommendation?.type),
        geneticCounseling: c.geneticCounselingRecommended,
        reevaluation: c.reevaluationRecommended,
        notesUntrusted: notes(scope, c.notes, local),
        omitted: local,
    };
}

function rdSummary(record: Json, scope: IScope) {
    const { limits } = scope;

    return {
        demographics: patientFacts(record.patient),
        diagnoses: take(scope, 'diagnoses', newestFirst(record.diagnoses, (d) => d.recordedOn), limits.items, (d) => {
            const local: Counts = {};

            return {
                codes: take(scope, 'codes', asArray(d.codes), limits.items, coding, local),
                verificationStatus: coding(d.verificationStatus),
                recordedOn: d.recordedOn,
                onsetDate: d.onsetDate,
                missingCodeReason: coding(d.missingCodeReason),
                notesUntrusted: notes(scope, d.notes, local),
                omitted: local,
            };
        }),
        hpoTerms: take(scope, 'hpoTerms', newestFirst(record.hpoTerms, (h) => h.recordedOn), limits.terms, (h) => coding(h.value)),
        gmfcs: take(scope, 'gmfcs', newestFirst(record.gmfcsStatus, (g) => g.effectiveDate), limits.items, (g) => ({
            date: g.effectiveDate,
            value: coding(g.value),
        })),
        ngs: take(scope, 'ngs', newestFirst(record.ngsReports, (r) => r.issuedOn), limits.reports, (r) => rdNgsReport(scope, r)),
        carePlans: take(scope, 'carePlans', newestFirst(record.carePlans, (c) => c.issuedOn), limits.carePlans, (c) => rdCarePlan(scope, c)),
        therapies: take(scope, 'therapies', newestFirst(asArray(record.therapies).map(current), therapyStart), limits.items, (t) => ({
            category: coding(t.category),
            type: coding(t.type),
            drugs: drugs(t.medication),
            period: period(t.period),
        })),
    };
}

/** Last resort: drops the last entry (the oldest, in dated lists) of the largest section until the summary fits, counting each. */
function trim(summary: Json): Json {
    const out: Json = { ...summary };
    const omitted: Counts = { ...summary.omitted };

    delete out.omitted;

    while (bytes({ ...out, omitted }) > RECORD_SUMMARY_MAX_BYTES) {
        let largest: string | undefined;
        let size = 0;

        for (const [key, value] of Object.entries(out)) {
            if (Array.isArray(value) && value.length > 0 && bytes(value) > size) {
                largest = key;
                size = bytes(value);
            }
        }

        if (!largest) {
            break;
        }

        out[largest] = out[largest].slice(0, -1);
        count(omitted, largest, 1);
    }

    return prune({ ...out, omitted });
}

/**
 * A compact clinical summary of one DIP patient record for the model. Structured fields carry no ids, systems or
 * the pseudonym, and numbers stay JSON numbers. Free-text notes come under `notesUntrusted`, redacted (pseudonym,
 * the record's ids, UUIDs, e-mail addresses and other id-like tokens, see createRedactor) and cut to 150 characters;
 * personal names in them are not removed. Dated lists are newest first. Lists are capped and tightened until the JSON fits
 * RECORD_SUMMARY_MAX_BYTES; whatever is left out is counted in `omitted`, for the whole summary and per entry.
 * `pseudonym` is the one the record was requested by; it is redacted too when it differs from `record.patient.id`.
 */
export function summarizeRecord(useCase: UseCase, record: Json, pseudonym?: string): Json {
    const base = {
        redact: createRedactor(record, pseudonym),
        supporting: supportingVariants(record.carePlans, new Set()),
        therapies: useCase === 'mtb' ? therapyIndex(record) : new Map<string, Json>(),
    };
    let summary: Json = {};

    for (const limits of LEVELS) {
        const scope: IScope = {
            ...base,
            limits,
            omitted: {},
        };
        const content = useCase === 'mtb' ? mtbSummary(record, scope) : rdSummary(record, scope);

        summary = prune({ ...content, omitted: scope.omitted });

        if (bytes(summary) <= RECORD_SUMMARY_MAX_BYTES) {
            return summary;
        }
    }

    return trim(summary);
}
