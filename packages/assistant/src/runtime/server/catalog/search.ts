import type { 
    CatalogSystem, 
    ICatalogCandidate, 
    ICatalogConcept, 
    ICatalogEntry, 
    ICatalogIndex, 
} from './types';

export function normaliseCatalogText(value: string): string {
    return value
        .toLowerCase()
        .replaceAll('ä', 'ae')
        .replaceAll('ö', 'oe')
        .replaceAll('ü', 'ue')
        .replaceAll('ß', 'ss')
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

export function normaliseCatalogCode(value: string): string {
    return value.toUpperCase().replace(/\s/g, '');
}

function tokens(value: string): string[] {
    const normalised = normaliseCatalogText(value);

    return normalised ? normalised.split(' ') : [];
}

function parentOf(system: CatalogSystem, concept: ICatalogConcept): string | undefined {
    if (concept.parent) {
        return concept.parent;
    }

    const key = system === 'hpo' ? 'superClasses' : 'SuperClasses';

    return concept.properties?.[key]?.[0];
}

function morphologyCodes(concepts: ICatalogConcept[]): Set<string> {
    const byCode = new Map(concepts.map((concept) => [concept.code, concept]));
    const result = new Set<string>();
    const pending = byCode.has('M') ? ['M'] : concepts.filter((concept) => /^\d{3}-\d{3}$|^\d{4}\/\d$/.test(concept.code)).map((concept) => concept.code);

    while (pending.length > 0) {
        const code = pending.pop()!;

        if (result.has(code)) {
            continue;
        }

        result.add(code);
        pending.push(...(byCode.get(code)?.children ?? []));
    }

    return result;
}

export function buildCatalogIndex(system: CatalogSystem, concepts: ICatalogConcept[]): ICatalogIndex {
    const morphology = system === 'icdo3m' ? morphologyCodes(concepts) : undefined;
    const entries: ICatalogEntry[] = [];

    for (const concept of concepts) {
        if (morphology && !morphology.has(concept.code)) {
            continue;
        }

        if (system === 'hpo' && concept.display.toLowerCase().startsWith('obsolete ')) {
            continue;
        }

        if (system === 'alphaid' && concept.properties?.validity?.[0] === '0') {
            continue;
        }

        let aliases: string[] = [];

        if (system === 'hgnc') {
            aliases = [...(concept.properties?.AliasSymbols ?? []), ...(concept.properties?.PreviousSymbols ?? [])];
        } else if (system === 'orpha') {
            aliases = concept.properties?.AlternativeTerms ?? [];
        }

        const names = system === 'hgnc' ? (concept.properties?.name ?? []) : [];
        const entry: ICatalogEntry = {
            code: concept.code,
            display: concept.display,
            texts: [concept.display, ...aliases, ...names],
            aliases,
        };
        const parent = parentOf(system, concept);

        if (parent) {
            entry.parent = parent;
        }

        const modifiers = concept.properties?.ValidModifierClasses;

        if (system === 'icd10gm' && modifiers?.length) {
            entry.modifiers = modifiers;
        }

        if (system === 'alphaid') {
            const icd = concept.properties?.['primary-code-1']?.[0]?.replace(/[+*!]$/, '');
            const orpha = concept.properties?.['orpha-code']?.[0];

            if (icd) {
                entry.alphaIcd = icd;
            }

            if (orpha) {
                entry.alphaOrpha = orpha;
            }
        }

        entries.push(entry);
    }

    const index: ICatalogIndex = {
        entries,
        byCode: new Map(),
        tokens: new Map(),
        vocabulary: new Set(),
    };

    entries.forEach((entry, id) => {
        index.byCode.set(normaliseCatalogCode(entry.code), id);

        for (const text of entry.texts) {
            for (const token of new Set(tokens(text))) {
                const ids = index.tokens.get(token) ?? new Set<number>();

                ids.add(id);
                index.tokens.set(token, ids);
                index.vocabulary.add(token);
            }
        }
    });

    return index;
}

function vocabularyMatch(part: string, vocabulary: Set<string>): boolean {
    if (part.length < 4) {
        return false;
    }

    if (vocabulary.has(part)) {
        return true;
    }

    for (const suffix of ['en', 'er', 'n', 's', 'e']) {
        if (part.endsWith(suffix) && vocabulary.has(part.slice(0, -suffix.length))) {
            return true;
        }
    }

    for (const word of vocabulary) {
        if (word.startsWith(part)) {
            return true;
        }
    }

    return false;
}

function compoundMatches(token: string, vocabulary: Set<string>): boolean {
    const visit = (offset: number): boolean => {
        if (offset === token.length) {
            return true;
        }

        for (let end = token.length; end >= offset + 4; end--) {
            if (vocabularyMatch(token.slice(offset, end), vocabulary) && visit(end)) {
                return true;
            }
        }

        return false;
    };

    return token.length >= 8 && visit(0);
}

function tokenWeight(token: string, words: string[], vocabulary: Set<string>): number {
    if (words.includes(token)) {
        return 1;
    }

    const hasPrefix = words.some((word) => word.startsWith(token));

    if (token.length >= 3 && hasPrefix) {
        return 0.7;
    }

    const hasSubstring = words.some((word) => word.includes(token));

    if (token.length >= 3 && hasSubstring) {
        return 0.55;
    }

    return compoundMatches(token, vocabulary) ? 0.6 : 0;
}

function candidate(index: ICatalogIndex, id: number): ICatalogCandidate {
    const entry = index.entries[id] as ICatalogEntry;
    const result: ICatalogCandidate = { code: entry.code, display: entry.display };

    if (entry.parent) {
        result.parent = entry.parent;
    }

    return result;
}

export function searchCatalogIndex(index: ICatalogIndex, term: string, limit: number): ICatalogCandidate[] {
    const code = normaliseCatalogCode(term);
    const exact = index.byCode.get(code);

    if (exact !== undefined) {
        return [candidate(index, exact)];
    }

    if (code.length >= 2 && !normaliseCatalogText(term).includes(' ')) {
        const prefix = index.entries
            .map((entry, id) => ({ entry, id }))
            .filter(({ entry }) => normaliseCatalogCode(entry.code).startsWith(code))
            .sort((a, b) => a.entry.code.length - b.entry.code.length || a.entry.code.localeCompare(b.entry.code))
            .slice(0, limit)
            .map(({ id }) => candidate(index, id));

        if (prefix.length > 0) {
            return prefix;
        }
    }

    const query = normaliseCatalogText(term);
    const queryTokens = tokens(term);

    if (!query || queryTokens.length === 0) {
        return [];
    }

    const scored: { id: number; score: number }[] = [];

    for (const [id, entry] of index.entries.entries()) {
        const textTokens = entry.texts.map(tokens);
        const weights = queryTokens.map((token) => Math.max(
            ...textTokens.map((words) => tokenWeight(token, words, index.vocabulary)),
        ));

        if (weights.includes(0)) {
            continue;
        }

        const displayNormalised = normaliseCatalogText(entry.display);
        const displayWords = tokens(entry.display);
        const allInDisplay = queryTokens.every((token) => tokenWeight(token, displayWords, index.vocabulary) > 0);
        let score = weights.reduce((sum, weight) => sum + weight, 0) / weights.length * 100;

        if (displayNormalised === query) {
            score += 200;
        }

        const hasExactAlias = entry.aliases.some((alias) => normaliseCatalogText(alias) === query);

        if (hasExactAlias) {
            score += 150;
        }

        const hasTextPrefix = entry.texts.some((text) => normaliseCatalogText(text).startsWith(query));

        if (hasTextPrefix) {
            score += 50;
        }

        if (allInDisplay) {
            score += 30;
        }

        if (hasExactAlias || displayNormalised === query) {
            score += entry.texts.length > 1 ? 300 : 0;
        }

        score -= entry.display.length / 20;
        scored.push({ id, score });
    }

    return scored
        .sort((a, b) => b.score - a.score || (index.entries[a.id]?.display ?? '').localeCompare(index.entries[b.id]?.display ?? ''))
        .slice(0, limit)
        .map(({ id }) => candidate(index, id));
}
