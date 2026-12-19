/**
 * German display for ISO dates (`2026-01-18` → `18.01.2026`, `2016-12` → `12.2016`).
 * Values that are not ISO dates are returned unchanged.
 */
export function formatDate(value?: string | null): string {
    if (!value) {
        return '';
    }

    const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T.*)?$/.exec(value);

    if (!match) {
        return value;
    }

    const [, year, month, day] = match;

    return day ? `${day}.${month}.${year}` : `${month}.${year}`;
}

/** `{ start, end }` → `18.01.2026 – 03.02.2026`; an open period shows only its start (`seit 18.01.2026`). */
export function formatPeriod(period?: { start?: string, end?: string } | null): string {
    if (!period?.start) {
        return period?.end ? `bis ${formatDate(period.end)}` : '';
    }

    return period.end ? `${formatDate(period.start)} – ${formatDate(period.end)}` : `seit ${formatDate(period.start)}`;
}

const AGE_UNITS: Record<string, [string, string]> = {
    years: ['Jahr', 'Jahre'],
    year: ['Jahr', 'Jahre'],
    a: ['Jahr', 'Jahre'],
    months: ['Monat', 'Monate'],
    month: ['Monat', 'Monate'],
    mo: ['Monat', 'Monate'],
    weeks: ['Woche', 'Wochen'],
    week: ['Woche', 'Wochen'],
    wk: ['Woche', 'Wochen'],
    days: ['Tag', 'Tage'],
    day: ['Tag', 'Tage'],
    d: ['Tag', 'Tage'],
};

/** Age with a German unit: `{ value: 77, unit: 'Years' }` → `77 Jahre`. Unknown units are kept. */
export function formatAge(age?: { value: number, unit?: string } | null): string {
    if (!age) {
        return '';
    }

    const value = Number.isSafeInteger(age.value) ? String(age.value) : age.value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    const unit = age.unit ? AGE_UNITS[age.unit.toLowerCase()] : undefined;

    if (!unit) {
        return age.unit ? `${value} ${age.unit}` : value;
    }

    return `${value} ${age.value === 1 ? unit[0] : unit[1]}`;
}

/** German display for common English code displays that backends send (ACMG class, zygosity, sequencing, units). */
const GERMAN_DISPLAYS: Record<string, string> = {
    heterozygous: 'heterozygot',
    homozygous: 'homozygot',
    hemizygous: 'hemizygot',
    'compound heterozygous': 'compound-heterozygot',
    pathogenic: 'pathogen',
    'likely pathogenic': 'wahrscheinlich pathogen',
    'uncertain significance': 'unklare Signifikanz (VUS)',
    'variant of uncertain significance': 'unklare Signifikanz (VUS)',
    unclear: 'unklare Signifikanz (VUS)',
    'comp-het': 'compound-heterozygot',
    hemi: 'hemizygot',
    'likely benign': 'wahrscheinlich benigne',
    benign: 'benigne',
    exome: 'Exom',
    genome: 'Genom',
    panel: 'Panel',
    other: 'Sonstige',
    unknown: 'unbekannt',
    'mutations per megabase': 'Mut/Mb',
    'mutations/mb': 'Mut/Mb',
    'mut/mb': 'Mut/Mb',
    // RD variant significance and inheritance
    'candidate variant': 'Kandidatenvariante',
    candidate: 'Kandidatenvariante',
    "variant in context of patient's disease": 'Variante im Kontext der Erkrankung',
    primary: 'Variante im Kontext der Erkrankung',
    dominant: 'dominant',
    recessive: 'rezessiv',
    'x-linked': 'X-chromosomal',
    // RD NGS report conclusions (the backend may send the bare code)
    'unclear-variant-in-disease': 'unklare Variante bei genetischer Erkrankung',
    'unclear variant in disease': 'unklare Variante bei genetischer Erkrankung',
    solved: 'gelöst',
    'partially-solved': 'teilweise gelöst',
    unsolved: 'ungelöst',
    // MTB copy number variant types
    'high-level-gain': 'hochgradige Amplifikation',
    'high level gain': 'hochgradige Amplifikation',
    'low-level-gain': 'geringgradiger Zugewinn',
    'low level gain': 'geringgradiger Zugewinn',
    loss: 'Verlust',
};

/** Short German ACMG class for a code 1–5 (`3` → `VUS`), for summary lines. */
const ACMG_SHORT: Record<string, string> = {
    1: 'benigne',
    2: 'wahrscheinlich benigne',
    3: 'VUS',
    4: 'wahrscheinlich pathogen',
    5: 'pathogen',
};

/** Long German ACMG class (`3` → `3 – unklare Signifikanz (VUS)`), shown after the label "ACMG-Klasse". */
const ACMG_LONG: Record<string, string> = {
    1: '1 – benigne',
    2: '2 – wahrscheinlich benigne',
    3: '3 – unklare Signifikanz (VUS)',
    4: '4 – wahrscheinlich pathogen',
    5: '5 – pathogen',
};

/**
 * German ACMG class of a coding. `short` gives the compact form for summary lines (`VUS`, `pathogen`);
 * otherwise the class number with its meaning (`3 – unklare Signifikanz (VUS)`). Unknown codes fall back to the translated display.
 */
export function acmgDisplay(value?: { code?: string, display?: string } | null, short = false): string {
    if (!value) {
        return '';
    }

    const code = (value.code ?? '').trim();
    const known = short ? ACMG_SHORT[code] : ACMG_LONG[code];

    return known ?? germanDisplay(value.display || value.code);
}

/**
 * German text for a backend display value (`Heterozygous` → `heterozygot`, `Likely pathogenic` →
 * `wahrscheinlich pathogen`). Values without a known translation are returned unchanged.
 */
export function germanDisplay(value?: string | null): string {
    if (!value) {
        return '';
    }

    return GERMAN_DISPLAYS[value.trim().toLowerCase()] ?? value;
}

/** Display of a coding (or a plain string the backend sent instead), translated where known. */
export function codingDisplay(value?: { code?: string, display?: string } | string | null): string {
    if (!value) {
        return '';
    }

    if (typeof value === 'string') {
        return germanDisplay(value);
    }

    return germanDisplay(value.display || value.code);
}

/** German percentage of a fraction (`0.7` → `70 %`, `0.125` → `12,5 %`). Non-numbers give `''`. */
export function formatPercent(fraction?: number | null, maximumFractionDigits = 1): string {
    if (typeof fraction !== 'number' || Number.isNaN(fraction)) {
        return '';
    }

    return fraction.toLocaleString('de-DE', { style: 'percent', maximumFractionDigits });
}
