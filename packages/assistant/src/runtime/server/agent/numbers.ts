/**
 * Number check: finds the numbers in an answer text (German format) and verifies
 * each against the evidence of the turn: the tool results and the arguments of the
 * tool calls that ran (e.g. `tmb: { min: 10 }`). The user's question is not evidence.
 *
 * German format: `.` is a thousands separator (`10.329` = 10329), `,` is the
 * decimal separator (`3,0` = 3.0), a space can be a thousands separator (`1 234` = 1234).
 * `6.8` (one or two digits after the dot) is read as a decimal.
 *
 * Digits that are part of a code or token are ignored: `C34`, `C34.1`, `HP:0001166`,
 * `8140/3`, `HGNC:6407`, `c.35G>T`, `p.(Gly12Cys)`, `q1`, `ICD-10-GM`, `ICD-O-3`.
 *
 * Percentages (`%` or `Prozent`) are checked against percentage evidence only, other
 * numbers against count evidence only. A number written with k decimals is verified
 * when an evidence value rounds to it at k decimals; percentages may also be rounded
 * to whole numbers. Other integers must match exactly.
 */

interface IFoundNumber {
    /** As written in the text, e.g. `10.329` or `3,0`. */
    raw: string;
    value: number;
    decimals: number;
    isPercent: boolean;
}

interface IEvidence {
    counts: number[];
    percents: number[];
}

/**
 * Masks code/token patterns by replacing them with spaces of the same length,
 * so positions stay aligned with the original text (needed for the unit look-ahead).
 */
function maskCodes(text: string): string {
    const blank = (m: string) => ' '.repeat(m.length);

    return text
        // HGVS notation: p.(Gly12Cys), c.35G>T
        .replace(/[cp]\.\([^)]*\)/g, blank)
        .replace(/[cp]\.\d+[A-Za-z]>[A-Za-z]/g, blank)
        // Prefixed catalogs: HP:0001166, HGNC:6407, ORPHA:558
        .replace(/[A-Za-z]+:\d[\w.]*/g, blank)
        // Morphology codes: 8140/3
        .replace(/\b\d{4}\/\d\b/g, blank)
        // Hyphenated acronyms with digits: ICD-10-GM, ICD-O-3 (not "Top-3")
        .replace(/\b[A-Z]{2,}(?:-[A-Z0-9]+)+\b/g, blank)
        // Letter-prefixed codes: C34, C34.1, I129606, G12C
        .replace(/[A-Za-z]+\d+(?:\.\d+)*[A-Za-z]*/g, blank)
        // Query handles: q1, q2
        .replace(/\bq\d+\b/g, blank);
}

/** Finds all numbers in the text, skipping codes and tokens. */
export function findNumbers(text: string): IFoundNumber[] {
    const masked = maskCodes(text);
    const results: IFoundNumber[] = [];
    // German thousands groups (dot or space-like separator), a dot decimal with 1-2 digits, or a plain number.
    const re = /\d{1,3}(?:[. \u00A0\u202F]\d{3})+(?:,\d+)?(?!\d)|\d+\.\d{1,2}(?!\d)|\d+(?:,\d+)?/g;
    let match: RegExpExecArray | null;

    while ((match = re.exec(masked)) !== null) {
        const raw = match[0];
        const dotDecimal = /^\d+\.\d{1,2}$/.test(raw);
        const normalized = dotDecimal ?
            raw :
            raw.replace(/[. \u00A0\u202F]/g, '').replace(',', '.');
        const fraction = dotDecimal ? raw.split('.')[1] : raw.split(',')[1];
        const after = text.slice(match.index + raw.length);

        results.push({
            raw,
            value: Number.parseFloat(normalized),
            decimals: fraction?.length ?? 0,
            isPercent: /^\s*(?:%|Prozent)/.test(after),
        });
    }

    return results;
}

/**
 * Collects evidence from a JSON structure: numeric values under a `percent` key are
 * percentages, other numeric values are counts. Strings (labels such as `35-40`,
 * statements such as `1.643 von 10.329 Patienten`) are scanned with the same
 * code-masking number finder.
 */
function collectEvidence(value: unknown, out: IEvidence, key = ''): void {
    // Not a count of anything a user asks about (gene-alterations: distinct entity/alteration rows).
    if (key === 'distinctCombinations') {
        return;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        (/percent/i.test(key) ? out.percents : out.counts).push(value);

        return;
    }

    if (typeof value === 'string') {
        for (const found of findNumbers(value)) {
            (found.isPercent ? out.percents : out.counts).push(found.value);
        }

        return;
    }

    if (Array.isArray(value)) {
        for (const item of value) {
            collectEvidence(item, out, key);
        }

        return;
    }

    if (value !== null && typeof value === 'object') {
        for (const [k, item] of Object.entries(value)) {
            collectEvidence(item, out, k);
        }
    }
}

/**
 * Returns the numbers in `text` (as written) that the evidence does not support
 * (rules: see the file header).
 */
export function findUnverifiedNumbers(text: string, evidence: unknown[]): string[] {
    const pool: IEvidence = { counts: [], percents: [] };

    for (const item of evidence) {
        collectEvidence(item, pool);
    }

    const unverified: string[] = [];

    for (const found of findNumbers(text)) {
        const candidates = found.isPercent ? pool.percents : pool.counts;
        const tolerance = found.decimals > 0 || found.isPercent ?
            0.5 * 10 ** -found.decimals + 1e-9 :
            0;

        const supported = candidates.some((n) => Math.abs(n - found.value) <= tolerance);

        if (!supported) {
            unverified.push(found.raw);
        }
    }

    return unverified;
}
