import { shortId } from '@dnpm-dip/kit';

const USE_CASES: Record<string, string> = {
    mtb: 'MTB',
    rd: 'RD',
};

export const PAGE_TITLE_SUFFIX = 'DNPM:DIP';

function decode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

// A six-character short code in the address is shown as typed, never hashed as if it were a pseudonym.
const SHORT_CODE = /^[0-9A-HJKMNP-TV-Z]{6}$/i;

function patientCode(value: string): string {
    const id = decode(value);

    return SHORT_CODE.test(id) ? id.toUpperCase() : shortId(id);
}

function useCasePageTitle(segments: string[]): string | undefined {
    const [section, id, sub, patientId] = segments;

    switch (section) {
        case undefined:
            return 'Suche';
        case 'patients':
            return id ? 'Patient öffnen' : 'Eigene Fälle';
        case 'similarity':
            return id ? `Ähnliche Patienten zu ${patientCode(id)}` : 'Ähnliche Patienten';
        case 'query':
            return sub === 'patients' && patientId ? `Patient ${shortId(decode(patientId))}` : 'Suchergebnis';
        case 'validation':
            return 'Validierungsmeldungen';
        default:
            return undefined;
    }
}

/**
 * Default document title for a route path, without the portal suffix. Pseudonyms never appear in
 * it (titles end up in the browser history); patient pages show the short code instead.
 */
export function resolvePageTitle(path: string): string | undefined {
    const segments = path.split(/[?#]/)[0]!.split('/').filter(Boolean);
    const [first, ...rest] = segments;

    if (!first) {
        return 'Startseite';
    }

    const useCase = USE_CASES[first.toLowerCase()];

    if (useCase) {
        const title = useCasePageTitle(rest);

        return title ? `${title} · ${useCase}` : useCase;
    }

    switch (first) {
        case 'login':
            return 'Anmelden';
        case 'logout':
            return 'Abmelden';
        case 'admin':
            return 'Administration';
        default:
            return undefined;
    }
}

export function formatPageTitle(title?: string | null): string {
    return title ? `${title} · ${PAGE_TITLE_SUFFIX}` : PAGE_TITLE_SUFFIX;
}

/**
 * Path the sidebar highlights: a record or similarity page opened from "Eigene Fälle"
 * (`?from=/{uc}/patients…`) belongs to "Eigene Fälle", not to "Suche". The origin may be one hop
 * further back: list → record → similarity carries `from=/{uc}/query/…/patients/<id>?from=/{uc}/patients`.
 */
export function resolveSidebarPath(path: string, from: unknown, depth = 0): string {
    if (typeof from !== 'string') {
        // A similarity page opened by a direct or shared link returns to the own cases (its back link does too).
        const direct = depth === 0 ? /^\/([a-z]+)\/similarity\//i.exec(path) : null;

        return direct && USE_CASES[direct[1]!.toLowerCase()] ? `/${direct[1]!.toLowerCase()}/patients` : path;
    }

    const match = /^\/([a-z]+)\/patients\/?(?:[?#]|$)/i.exec(from);

    if (!match || !USE_CASES[match[1]!.toLowerCase()]) {
        return depth < 2 ? resolveNestedFrom(path, from, depth) : path;
    }

    const useCase = match[1]!.toLowerCase();

    if (!new RegExp(`^/${useCase}/(query|similarity)/`, 'i').test(path)) {
        return path;
    }

    return `/${useCase}/patients`;
}

function resolveNestedFrom(path: string, from: string, depth: number): string {
    const match = /^\/([a-z]+)\/query\/[^/?#]+\/patients\/[^/?#]+(?:\/[^?#]*)?\?([^#]*)/i.exec(from);

    if (!match || !USE_CASES[match[1]!.toLowerCase()] || !path.toLowerCase().startsWith(`/${match[1]!.toLowerCase()}/`)) {
        return path;
    }

    const nested = new URLSearchParams(match[2]).get('from');

    return resolveSidebarPath(path, nested ?? undefined, depth + 1);
}
