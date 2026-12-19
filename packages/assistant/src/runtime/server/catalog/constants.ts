import type { CatalogSystem } from './types';

export const CATALOG_URIS: Record<CatalogSystem, string> = {
    icd10gm: 'http://fhir.de/CodeSystem/bfarm/icd-10-gm',
    icdo3m: 'urn:oid:2.16.840.1.113883.6.43.1',
    hgnc: 'https://www.genenames.org/',
    atc: 'http://fhir.de/CodeSystem/bfarm/atc',
    hpo: 'https://hpo.jax.org',
    orpha: 'https://www.orpha.net',
    alphaid: 'https://www.bfarm.de/DE/Kodiersysteme/Terminologien/Alpha-ID-SE',
};

export const RD_DIAGNOSIS_URIS = {
    orpha: CATALOG_URIS.orpha,
    icd10gm: CATALOG_URIS.icd10gm,
    alphaid: CATALOG_URIS.alphaid,
} as const;
