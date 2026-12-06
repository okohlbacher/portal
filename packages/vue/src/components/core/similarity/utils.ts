export const similarityFocus = 'focus:ring-0 focus:[box-shadow:none]! focus:not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2! focus-visible:outline-primary-500 focus-visible:transition-none';

export function toneClass(tone : string) {
    if (tone === 'HIGH') {
        return 'bg-primary-600 text-on-primary dark:bg-primary-500 dark:text-bg';
    }

    if (tone === 'MEDIUM') {
        return 'border border-primary-500 bg-primary-500/10 text-fg';
    }

    if (tone === 'CONFLICT') {
        return 'bg-error-500/10 text-error-800 dark:bg-error-500/12 dark:text-error-200';
    }

    if (tone === 'LOW') {
        return 'text-fg font-semibold';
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
