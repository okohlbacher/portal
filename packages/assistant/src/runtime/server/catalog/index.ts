import type { IDipClient } from '../types';
import { CATALOG_URIS } from './constants';
import { buildCatalogIndex, normaliseCatalogCode, searchCatalogIndex } from './search';
import type {
    CatalogSystem,
    ICatalogCandidate,
    ICatalogEntry,
    ICatalogIndex,
    ICatalogTermResult,
    ICodeSystem,
    ICodeSystemInfoCollection,
} from './types';

let infoLoad: Promise<ICodeSystemInfoCollection> | undefined;
const indexLoads = new Map<CatalogSystem, Promise<ICatalogIndex>>();

async function loadInfo(dip: IDipClient): Promise<ICodeSystemInfoCollection> {
    if (!infoLoad) {
        const pending = dip.get<ICodeSystemInfoCollection>('coding/codesystems');

        infoLoad = pending;

        try {
            return await pending;
        } catch (error) {
            if (infoLoad === pending) {
                infoLoad = undefined;
            }

            throw error;
        }
    }

    return infoLoad;
}

async function loadIndex(dip: IDipClient, system: CatalogSystem): Promise<ICatalogIndex> {
    const existing = indexLoads.get(system);

    if (existing) {
        return existing;
    }

    const pending = (async () => {
        const info = await loadInfo(dip);
        const uri = CATALOG_URIS[system];
        const metadata = info.entries.find((entry) => entry.uri === uri);

        if (!metadata) {
            throw new Error(`DIP does not advertise the ${system} catalog`);
        }

        const version = metadata.latestVersion === '-' || metadata.latestVersion === 'N/A' ? undefined : metadata.latestVersion;
        const response = await dip.get<ICodeSystem>('coding/codesystems', { query: { uri, version } });

        return buildCatalogIndex(system, response.concepts ?? []);
    })();

    indexLoads.set(system, pending);

    try {
        return await pending;
    } catch (error) {
        if (indexLoads.get(system) === pending) {
            indexLoads.delete(system);
        }

        throw error;
    }
}

function entryAt(index: ICatalogIndex, code: string): ICatalogEntry | undefined {
    const normalised = normaliseCatalogCode(code);
    const id = index.byCode.get(normalised) ?? index.byCode.get(`ORPHA:${normalised}`);

    return id === undefined ? undefined : index.entries[id];
}

export async function getCatalogEntry(dip: IDipClient, system: CatalogSystem, code: string): Promise<ICatalogEntry | undefined> {
    const index = await loadIndex(dip, system);
    const direct = entryAt(index, code);

    if (direct || system !== 'icd10gm') {
        return direct;
    }

    const normalised = normaliseCatalogCode(code);
    const parent = entryAt(index, normalised.slice(0, -1));

    if (!parent?.modifiers?.includes(normalised.slice(-1))) {
        return undefined;
    }

    return {
        code: normalised,
        display: parent.display,
        parent: parent.code,
        texts: [parent.display],
        aliases: [],
    };
}

export async function hasCode(dip: IDipClient, system: CatalogSystem, code: string): Promise<boolean> {
    return (await getCatalogEntry(dip, system, code)) !== undefined;
}

async function bridgeCandidates(
    dip: IDipClient,
    system: 'icd10gm' | 'orpha',
    term: string,
    limit: number,
): Promise<ICatalogCandidate[]> {
    const alphaIndex = await loadIndex(dip, 'alphaid');
    const alpha = searchCatalogIndex(alphaIndex, term, Math.max(limit * 3, 10));
    const targetIndex = await loadIndex(dip, system);
    const results: ICatalogCandidate[] = [];
    const seen = new Set<string>();

    for (const hit of alpha) {
        const alphaEntry = entryAt(alphaIndex, hit.code);
        const mapped = system === 'icd10gm' ? alphaEntry?.alphaIcd : alphaEntry?.alphaOrpha;

        if (!mapped) {
            continue;
        }

        let code = mapped;

        if (system === 'icd10gm' && /.\.[89]$/.test(code)) {
            const parentCode = code.slice(0, -2);

            if (entryAt(targetIndex, parentCode)) {
                code = parentCode;
            }
        }

        const target = entryAt(targetIndex, code);

        if (!target || seen.has(target.code)) {
            continue;
        }

        seen.add(target.code);

        const item: ICatalogCandidate = { code: target.code, display: target.display };

        if (target.parent) {
            item.parent = target.parent;
        }

        results.push(item);

        if (results.length === limit) {
            break;
        }
    }

    return results;
}

export async function lookupCatalog(
    dip: IDipClient,
    system: CatalogSystem,
    terms: string[],
    limit = 8,
): Promise<ICatalogTermResult[]> {
    const index = await loadIndex(dip, system);
    const results: ICatalogTermResult[] = [];

    for (const term of terms) {
        let candidates = searchCatalogIndex(index, term, limit);

        if (candidates.length === 0 && (system === 'icd10gm' || system === 'orpha')) {
            candidates = await bridgeCandidates(dip, system, term, limit);
        }

        results.push({ term, candidates });
    }

    return results;
}

export function resetCatalogCache(): void {
    infoLoad = undefined;
    indexLoads.clear();
}

export { CATALOG_URIS, RD_DIAGNOSIS_URIS } from './constants';
export { normaliseCatalogCode, normaliseCatalogText } from './search';
export type { 
    CatalogSystem, 
    ICatalogCandidate, 
    ICatalogEntry, 
    ICatalogTermResult, 
} from './types';
