export type CatalogSystem = 'icd10gm' | 'icdo3m' | 'hgnc' | 'atc' | 'hpo' | 'orpha' | 'alphaid';

export interface ICodeSystemInfo {
    uri: string;
    latestVersion: string;
}

export interface ICodeSystemInfoCollection {
    entries: ICodeSystemInfo[];
}

export interface ICatalogConcept {
    code: string;
    display: string;
    parent?: string;
    children?: string[];
    properties?: Record<string, string[]>;
}

export interface ICodeSystem {
    concepts?: ICatalogConcept[];
}

export interface ICatalogEntry {
    code: string;
    display: string;
    parent?: string;
    texts: string[];
    aliases: string[];
    alphaIcd?: string;
    alphaOrpha?: string;
    /** ICD-10-GM: characters that may be appended to this code as a modifier (`ValidModifierClasses`). */
    modifiers?: string[];
}

export interface ICatalogIndex {
    entries: ICatalogEntry[];
    byCode: Map<string, number>;
    tokens: Map<string, Set<number>>;
    vocabulary: Set<string>;
}

export interface ICatalogCandidate {
    code: string;
    display: string;
    parent?: string;
}

export interface ICatalogTermResult {
    term: string;
    candidates: ICatalogCandidate[];
}
