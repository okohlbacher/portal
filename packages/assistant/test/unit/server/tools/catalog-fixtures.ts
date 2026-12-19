import alpha from '../../../fixtures/catalogs/alpha-id-se.2026.sample.json';
import atc from '../../../fixtures/catalogs/atc.2026.sample.json';
import infos from '../../../fixtures/catalogs/codesystems.list.json';
import hgnc from '../../../fixtures/catalogs/hgnc.sample.json';
import hpo from '../../../fixtures/catalogs/hpo.sample.json';
import icd10 from '../../../fixtures/catalogs/icd-10-gm.2026.sample.json';
import icdo3 from '../../../fixtures/catalogs/icd-o-3.morphology.sample.json';
import orpha from '../../../fixtures/catalogs/ordo.4.9.sample.json';

const catalogs: Record<string, unknown> = {
    [icd10.uri]: icd10,
    [icdo3.uri]: icdo3,
    [hgnc.uri]: hgnc,
    [atc.uri]: atc,
    [hpo.uri]: hpo,
    [orpha.uri]: orpha,
    [alpha.uri]: alpha,
};

export function catalogFixture(path: string, uri?: string): unknown {
    if (path !== 'coding/codesystems') {
        throw new Error(`Unexpected catalog path ${path}`);
    }

    if (!uri) {
        return infos;
    }

    const catalog = catalogs[uri];

    if (!catalog) {
        throw new Error(`No catalog fixture for ${uri}`);
    }

    return catalog;
}
