export const similarityFocus = 'focus:ring-0 focus:[box-shadow:none]! focus:not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2! focus-visible:outline-primary-500 focus-visible:transition-none';

export function toneClass(tone : string) {
    if (tone === 'HIGH') {
        return 'bg-success-500/20 text-success-800 dark:text-success-200';
    }

    if (tone === 'MEDIUM') {
        return 'bg-warning-500/20 text-warning-800 dark:text-warning-200';
    }

    if (tone === 'CONFLICT') {
        return 'bg-error-500/10 text-error-800 dark:bg-error-500/12 dark:text-error-200';
    }

    if (tone === 'LOW') {
        return 'bg-fg/10 text-fg font-semibold';
    }

    return ['EXACT', 'PARTIAL', 'WARN', 'INFO'].includes(tone) ? 'text-fg' : 'text-fg-muted font-normal';
}

export function toneIcon(tone : string) {
    if (tone === 'CONFLICT' || tone === 'WARN') {
        return 'fa6-solid:triangle-exclamation';
    }

    return undefined;
}

export function marker(tone : string) {
    if (tone === 'EXACT') {
        return '= ';
    }

    if (tone === 'PARTIAL') {
        return '≈ ';
    }

    if (tone === 'CONFLICT') {
        return 'Widerspruch: ';
    }

    return tone === 'WARN' ? 'Hinweis: ' : '';
}

/** Spoken form of the relation marker; the glyphs are hidden from screen readers. */
export function markerSpeech(tone : string) {
    if (tone === 'EXACT') {
        return 'gleich: ';
    }

    return tone === 'PARTIAL' ? 'verwandt: ' : '';
}

// Relations an exact match ("=") already states; tiles leave them out to keep a criterion on one line.
const IMPLIED_EXACT_RELATIONS = new Set(['gleicher Term', 'gleiche Variante', 'gleiche Diagnose', 'gleicher Wirkstoff', 'gleicher Wert']);

/** Tile text of a match: its display, plus the relation unless the "=" marker already says it. */
export function matchText(match : {
    display? : string | null, 
    relation? : string | null, 
    tone : string 
}) {
    const display = match.display ?? '–';

    if (!match.relation || (match.tone === 'EXACT' && IMPLIED_EXACT_RELATIONS.has(match.relation))) {
        return display;
    }

    return `${display} · ${match.relation}`;
}

/** Splits text at runs of tier glyphs (●○) so they can be hidden from screen readers. */
export function glyphParts(text : string) {
    return text.split(/([●○]+\s?)/).filter(Boolean).map((part) => ({ text: part, glyph: /^[●○]/.test(part) }));
}

/** Patient link page that resolves the pseudonym and opens the record. */
export function patientHref(useCase : string, patientId : string) {
    return `/${useCase.toLowerCase()}/patients/${encodeURIComponent(patientId)}`;
}

/** Name of the row score: a weighted sum when the metric weighs criteria, otherwise the metric's own score. */
export function scoreName(aggregationKind : string) {
    return aggregationKind === 'WEIGHTED_SUM' ? 'Gewichteter Wert' : 'Ähnlichkeitswert';
}

export function numberText(value : number, digits = 2) {
    return value.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function featureStateText(state : string, action = false) {
    if (state === 'MUST') {
        return 'muss übereinstimmen';
    }

    if (state === 'IGNORE') {
        return action ? 'nicht berücksichtigen' : 'nicht berücksichtigt';
    }

    return action ? 'berücksichtigen' : 'berücksichtigt';
}

/** Known reasons why a criterion cannot be compared for the index patient, keyed `<USE CASE>:<modality id>`. */
const INDEX_GAP_REASONS : Record<string, string> = { 'MTB:therapy': 'keine begonnene Therapie' };

/**
 * Criteria without a basis for comparison at the index patient, with the reason where it is known:
 * `Ohne Vergleichsgrundlage beim Indexpatienten: Therapie (keine begonnene Therapie)`.
 */
export function indexGapText(
    modalities : { id : string, label : string }[],
    assessable : Record<string, boolean> | undefined | null,
    useCase? : string,
) {
    const items = modalities.filter((m) => assessable?.[m.id] === false).map((m) => {
        const reason = useCase ? INDEX_GAP_REASONS[`${useCase.toUpperCase()}:${m.id}`] : undefined;

        return reason ? `${m.label} (${reason})` : m.label;
    });

    return items.length ? `Ohne Vergleichsgrundlage beim Indexpatienten: ${items.join(', ')}` : '';
}
