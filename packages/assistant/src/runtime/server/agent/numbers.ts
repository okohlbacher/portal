/**
 * Number check: finds the numbers and dates in an answer text (German format) and verifies
 * each against the evidence of the turn: the tool results and the arguments of the
 * tool calls that ran (e.g. `tmb: { min: 10 }`). The user's question is not evidence.
 *
 * German format: `.` is a thousands separator (`10.329` = 10329), `,` is the
 * decimal separator (`3,0` = 3.0), a space can be a thousands separator (`1 234` = 1234).
 * A dot that cannot separate thousands is a decimal point: `6.8`, `0.412`, `0.4121`.
 * In evidence strings, which interpolate plain JS numbers (`VAF 0.4121`, `7.894 mut/Mb`),
 * a dot before exactly three digits counts both ways (`7.894` = 7894 or 7.894).
 *
 * Dates are checked as dates, never as numbers, in the answer and in the evidence:
 * `31.01.2026`, `3.1.2026`, `31. Januar 2026`, `31. Jan. 2026`, `2026-01-31` (day),
 * `31. Januar` (day without year), `01/2026`, `Januar 2026`, `2026-01` (month).
 * An answer date is verified when an evidence date has the same day (or lies in the same
 * month); a date that does not exist (`31.02.2026`) never is. A bare year (`2026`) is
 * verified by a count or by the year of an evidence date. Unverified dates are reported as written.
 *
 * Digits that are part of a code or token are ignored: `C34`, `C34.1`, `HP:0001166`,
 * `8140/3`, `HGNC:6407`, `c.35G>T`, `p.(Gly12Cys)`, `ICD-10-GM`, `ICD-O-3`, the handles
 * `q1` and `p1`, and 6-character short codes in Crockford base32 (`2DZWYQ`, `NAV0BJ`).
 *
 * Percentages (`%` or `Prozent`) are checked against percentage evidence only: values under
 * a `percent` key, percentages in strings, fractions between 0 and 1 times 100
 * (`0.41` supports `41 %`), and PD-L1 TPS values (`tpsScore: 80` supports `80 %` and `80`).
 * Other numbers are checked against count evidence only.
 * A number written with k decimals is verified when an evidence value rounds to it at
 * k decimals; percentages may also be rounded to whole numbers. Other integers must match exactly.
 */

interface IFoundNumber {
    /** As written in the text, e.g. `10.329` or `3,0`. */
    raw: string;
    /** Position in the text. */
    index: number;
    value: number;
    decimals: number;
    isPercent: boolean;
}

interface IFoundDate {
    /** As written in the text, e.g. `31.01.2026` or `Januar 2026`. */
    raw: string;
    index: number;
    /**
     * Normalised keys: the first is the date itself (`2026-01-31`, `2026-01` or `--01-31`),
     * the others are the coarser dates it supports as evidence. Empty for a date that does not exist.
     */
    keys: string[];
    year?: number;
}

interface IEvidence {
    counts: number[];
    percents: number[];
    /** Keys of the evidence dates (see IFoundDate.keys). */
    dates: Set<string>;
    years: Set<number>;
}

interface IDateParts {
    year?: number;
    month: number;
    day?: number;
}

interface IDatePattern {
    re: RegExp;
    parts(match: RegExpMatchArray): IDateParts;
}

const MONTH_NUMBERS: Record<string, number> = {
    januar: 1,
    jan: 1,
    februar: 2,
    feb: 2,
    märz: 3,
    maerz: 3,
    mär: 3,
    mrz: 3,
    april: 4,
    apr: 4,
    mai: 5,
    juni: 6,
    jun: 6,
    juli: 7,
    jul: 7,
    august: 8,
    aug: 8,
    september: 9,
    sept: 9,
    sep: 9,
    oktober: 10,
    okt: 10,
    november: 11,
    nov: 11,
    dezember: 12,
    dez: 12,
};

const MONTH = `(${Object.keys(MONTH_NUMBERS).sort((a, b) => b.length - a.length).join('|')})(?!\\p{L})`;
const YEAR = '((?:19|20)\\d{2})';

function monthNumber(name: string | undefined): number {
    return MONTH_NUMBERS[(name ?? '').toLowerCase()] ?? 0;
}

function int(value: string | undefined): number {
    return Number.parseInt(value ?? '', 10);
}

/** Applied in this order; each match is masked before the next pattern runs. */
const DATE_PATTERNS: IDatePattern[] = [
    {
        // 2026-01-31, also with a time: 2026-01-31T10:00:00Z
        re: new RegExp(`(?<!\\d)${YEAR}-(\\d{2})-(\\d{2})(?:T[\\d:.]+(?:Z|[+-]\\d{2}:?\\d{2})?)?(?!\\d)`, 'g'),
        parts: (m) => ({
            year: int(m[1]), 
            month: int(m[2]), 
            day: int(m[3]), 
        }),
    },
    {
        // 31.01.2026, 3.1.2026
        re: new RegExp(`(?<![\\d.])(\\d{1,2})\\.(\\d{1,2})\\.${YEAR}(?!\\d)`, 'g'),
        parts: (m) => ({
            day: int(m[1]), 
            month: int(m[2]), 
            year: int(m[3]), 
        }),
    },
    {
        // 31. Januar 2026, 31. Jan. 2026, 31. Januar
        re: new RegExp(`(?<![\\d.])(\\d{1,2})\\.\\s*${MONTH}(?:(?:\\.\\s*|\\s+)${YEAR}(?!\\d))?`, 'giu'),
        parts: (m) => ({
            day: int(m[1]), 
            month: monthNumber(m[2]), 
            year: m[3] ? int(m[3]) : undefined, 
        }),
    },
    {
        // Januar 2026, Jan. 2026
        re: new RegExp(`(?<!\\p{L})${MONTH}(?:\\.\\s*|\\s+)${YEAR}(?!\\d)`, 'giu'),
        parts: (m) => ({ month: monthNumber(m[1]), year: int(m[2]) }),
    },
    {
        // 01/2026
        re: new RegExp(`(?<![\\d/.,])(\\d{1,2})/${YEAR}(?![\\d/])`, 'g'),
        parts: (m) => ({ month: int(m[1]), year: int(m[2]) }),
    },
    {
        // 2026-01
        re: new RegExp(`(?<![\\d-])${YEAR}-(0[1-9]|1[0-2])(?![\\d-])`, 'g'),
        parts: (m) => ({ year: int(m[1]), month: int(m[2]) }),
    },
];

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

/** Normalised keys of a date (see IFoundDate.keys); empty when the date does not exist. */
function dateKeys({
    year, 
    month, 
    day, 
}: IDateParts): string[] {
    if (!(month >= 1 && month <= 12)) {
        return [];
    }

    if (day === undefined) {
        return year === undefined ? [] : [`${year}-${pad(month)}`];
    }

    // Without a year, 29 February is allowed (leap year 2000).
    const days = new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();

    if (!(day >= 1 && day <= days)) {
        return [];
    }

    const dayMonth = `--${pad(month)}-${pad(day)}`;

    return year === undefined ?
        [dayMonth] :
        [`${year}-${pad(month)}-${pad(day)}`, `${year}-${pad(month)}`, dayMonth];
}

function blank(text: string): string {
    return ' '.repeat(text.length);
}

/**
 * Finds the dates in the text. Returns them with the text in which they are masked by
 * spaces of the same length, so positions stay aligned with the original text.
 */
function findDates(text: string): { dates: IFoundDate[]; masked: string } {
    const dates: IFoundDate[] = [];
    let masked = text;

    for (const pattern of DATE_PATTERNS) {
        for (const match of masked.matchAll(pattern.re)) {
            const index = match.index ?? 0;
            const parts = pattern.parts(match);
            const keys = dateKeys(parts);

            dates.push({
                raw: text.slice(index, index + match[0].length),
                index,
                keys,
                year: keys.length > 0 ? parts.year : undefined,
            });
        }

        masked = masked.replace(pattern.re, blank);
    }

    return { dates, masked };
}

/**
 * Masks code/token patterns by replacing them with spaces of the same length,
 * so positions stay aligned with the original text (needed for the unit look-ahead).
 */
function maskCodes(text: string): string {
    return text
        // HGVS notation: p.(Gly12Cys), c.35G>T, c.-124C>T, c.123+1G>A, c.123_125del
        .replace(/[cp]\.\([^)]*\)/g, blank)
        .replace(/\b[cgp]\.[-*]?\d[\w*+>-]*/g, blank)
        // Prefixed catalogs: HP:0001166, HGNC:6407, ORPHA:558
        .replace(/[A-Za-z]+:\d[\w.]*/g, blank)
        // Morphology codes: 8140/3
        .replace(/\b\d{4}\/\d\b/g, blank)
        // Hyphenated acronyms with digits: ICD-10-GM, ICD-O-3 (not "Top-3")
        .replace(/\b[A-Z]{2,}(?:-[A-Z0-9]+)+\b/g, blank)
        // Patient short codes, 6 characters of Crockford base32 with at least one letter: 2DZWYQ, 1G5RSQ
        .replace(/\b(?=[0-9A-Z]*[A-Z])[0-9A-HJKMNP-TV-Z]{6}\b/g, blank)
        // Letter-prefixed codes: C34, C34.1, I129606, G12C, L01EG02
        .replace(/[A-Za-z]+\d+(?:\.\d+)*(?:[A-Za-z]+\d*)*/g, blank)
        // Query and patient handles: q1, p2
        .replace(/\b[pq]\d+\b/g, blank);
}

const GERMAN_THOUSANDS = /^[1-9]\d{0,2}(?:[. \u00A0\u202F]\d{3})+(?:,\d+)?$/;

/** Scores in percent that are written with or without the unit (`TPS 80 %`, `TPS 80`): count and percentage evidence. */
const PERCENT_SCORES = new Set(['tpsScore']);

/**
 * Finds the numbers in a text whose dates and codes are already masked. `inEvidence` adds the
 * dot-decimal reading of `7.894` (see the file header).
 */
function scanNumbers(text: string, masked: string, inEvidence: boolean): IFoundNumber[] {
    const results: IFoundNumber[] = [];
    // German thousands groups (dot or space-like separator), a dot decimal, or a plain number with an optional decimal comma.
    const re = /[1-9]\d{0,2}(?:[. \u00A0\u202F]\d{3})+(?:,\d+)?(?!\d)|\d+\.\d+(?!\d)|\d+(?:,\d+)?/g;
    let match: RegExpExecArray | null;

    while ((match = re.exec(masked)) !== null) {
        const raw = match[0];
        const thousands = GERMAN_THOUSANDS.test(raw);
        const dotDecimal = !thousands && raw.includes('.');
        const normalized = dotDecimal ?
            raw :
            raw.replace(/[. \u00A0\u202F]/g, '').replace(',', '.');
        const fraction = dotDecimal ? raw.split('.')[1] : raw.split(',')[1];
        const after = text.slice(match.index + raw.length);
        const isPercent = /^\s*(?:%|Prozent)/.test(after);

        results.push({
            raw,
            index: match.index,
            value: Number.parseFloat(normalized),
            decimals: fraction?.length ?? 0,
            isPercent,
        });

        if (inEvidence && /^[1-9]\d{0,2}\.\d{3}$/.test(raw)) {
            results.push({
                raw,
                index: match.index,
                value: Number.parseFloat(raw),
                decimals: 3,
                isPercent,
            });
        }
    }

    return results;
}

/** Finds all numbers in the text, skipping dates, codes and tokens. */
export function findNumbers(text: string): IFoundNumber[] {
    return scanNumbers(text, maskCodes(findDates(text).masked), false);
}

/**
 * Collects evidence from a JSON structure: numeric values under a `percent` key are
 * percentages, values under a PERCENT_SCORES key are both, other numeric values are counts.
 * Strings (labels such as `35-40`, statements such as `1.643 von 10.329 Patienten`, dates
 * such as `2026-01-31`) are scanned with the same date and code masking as the answer.
 */
function collectEvidence(value: unknown, out: IEvidence, key = ''): void {
    // Not a count of anything a user asks about (gene-alterations: distinct entity/alteration rows).
    if (key === 'distinctCombinations') {
        return;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
        (/percent/i.test(key) ? out.percents : out.counts).push(value);

        if (PERCENT_SCORES.has(key)) {
            out.percents.push(value);
        }

        return;
    }

    if (typeof value === 'string') {
        const { dates, masked } = findDates(value);

        for (const date of dates) {
            for (const dateKey of date.keys) {
                out.dates.add(dateKey);
            }

            if (date.year !== undefined) {
                out.years.add(date.year);
            }
        }

        for (const found of scanNumbers(value, maskCodes(masked), true)) {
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

function isSupported(found: IFoundNumber, pool: IEvidence): boolean {
    const candidates = found.isPercent ? pool.percents : pool.counts;
    const tolerance = found.decimals > 0 || found.isPercent ?
        0.5 * 10 ** -found.decimals + 1e-9 :
        0;

    const supported = candidates.some((n) => Math.abs(n - found.value) <= tolerance);

    return supported || (!found.isPercent && /^(?:19|20)\d{2}$/.test(found.raw) && pool.years.has(found.value));
}

/**
 * Returns the numbers and dates in `text` (as written, in text order) that the evidence
 * does not support (rules: see the file header).
 */
export function findUnverifiedNumbers(text: string, evidence: unknown[]): string[] {
    const pool: IEvidence = {
        counts: [],
        percents: [],
        dates: new Set(),
        years: new Set(),
    };

    for (const item of evidence) {
        collectEvidence(item, pool);
    }

    for (const count of pool.counts) {
        if (count > 0 && count < 1) {
            pool.percents.push(count * 100);
        }
    }

    const { dates, masked } = findDates(text);
    const unverified: { raw: string; index: number }[] = dates.filter((date) => {
        const [key] = date.keys;

        return key === undefined || !pool.dates.has(key);
    });

    for (const found of scanNumbers(text, maskCodes(masked), false)) {
        if (!isSupported(found, pool)) {
            unverified.push(found);
        }
    }

    return unverified.sort((a, b) => a.index - b.index).map((item) => item.raw);
}
