// @vitest-environment node
import { 
    beforeEach, 
    describe, 
    expect, 
    it, 
} from 'vitest';
import {
    getCatalogEntry,
    hasCode,
    lookupCatalog,
    resetCatalogCache,
} from '../../../../src/runtime/server/catalog';
import { CATALOG_URIS } from '../../../../src/runtime/server/catalog/constants';
import { catalogFixture } from '../tools/catalog-fixtures';
import { createFakeDip } from '../tools/fake';

function fake() {
    return createFakeDip(({ path, options }) => catalogFixture(path, options.query?.uri as string | undefined));
}

describe('catalog index', () => {
    beforeEach(resetCatalogCache);

    it('finds exact codes and German display text', async () => {
        const { dip } = fake();
        const exact = await lookupCatalog(dip, 'icd10gm', ['c34']);

        expect(exact[0].candidates[0]).toEqual({
            code: 'C34',
            display: 'Bösartige Neubildung der Bronchien und der Lunge',
            parent: 'C30-C39',
        });

        const display = await lookupCatalog(dip, 'icd10gm', ['Marfan']);

        expect(display[0].candidates[0].code).toBe('Q87.4');

        const alias = await lookupCatalog(dip, 'hgnc', ['HER2']);

        expect(alias[0].candidates[0]).toMatchObject({ code: 'HGNC:3430', display: 'ERBB2' });
    });

    it('bridges a German lay term through Alpha-ID-SE to a general ICD-10 code', async () => {
        const { dip, calls } = fake();
        const result = await lookupCatalog(dip, 'icd10gm', ['Brustkrebs']);

        expect(result[0].candidates[0]).toMatchObject({ code: 'C50', parent: 'C50-C50' });
        expect(calls.some((call) => call.options.query?.uri === CATALOG_URIS.alphaid)).toBe(true);
    });

    it('supports morphology substring matching and ICD-10 modifier parents', async () => {
        const { dip } = fake();
        const result = await lookupCatalog(dip, 'icdo3m', ['adenokarz']);

        expect(result[0].candidates[0].code).toBe('8140/3');
        await expect(hasCode(dip, 'icd10gm', 'M07.00')).resolves.toBe(true);
        await expect(hasCode(dip, 'icd10gm', 'M07.99')).resolves.toBe(false);
    });

    it('accepts an ICD-10-GM modifier only when the parent lists it as valid', async () => {
        const { dip } = fake();

        await expect(getCatalogEntry(dip, 'icd10gm', 'm07.07')).resolves.toMatchObject({ code: 'M07.07', parent: 'M07.0' });
        await expect(hasCode(dip, 'icd10gm', 'M07.01')).resolves.toBe(false);
        await expect(hasCode(dip, 'icd10gm', 'C34X')).resolves.toBe(false);
        await expect(hasCode(dip, 'icd10gm', 'C34.10')).resolves.toBe(false);
        await expect(hasCode(dip, 'icd10gm', 'C349')).resolves.toBe(false);
    });

    it('resolves loose spellings to the canonical catalog code', async () => {
        const { dip } = fake();
        const code = async (system: Parameters<typeof getCatalogEntry>[1], value: string) => (await getCatalogEntry(dip, system, value))?.code;

        await expect(code('icd10gm', ' c 34 ')).resolves.toBe('C34');
        await expect(code('orpha', '558')).resolves.toBe('ORPHA:558');
        await expect(code('orpha', 'orpha:558')).resolves.toBe('ORPHA:558');
        await expect(code('hpo', 'hp:0001166')).resolves.toBe('HP:0001166');
        await expect(code('hgnc', 'hgnc:6407')).resolves.toBe('HGNC:6407');
        await expect(code('atc', 'l01xx73')).resolves.toBe('L01XX73');
        await expect(code('alphaid', 'i19094')).resolves.toBe('I19094');
        await expect(code('icdo3m', ' 8140/3 ')).resolves.toBe('8140/3');
    });

    it('loads one catalog once under concurrent calls and versions ATC', async () => {
        const { dip, calls } = fake();

        await Promise.all([
            hasCode(dip, 'icd10gm', 'C34'),
            hasCode(dip, 'icd10gm', 'C50'),
            lookupCatalog(dip, 'icd10gm', ['Marfan']),
        ]);
        expect(calls.filter((call) => call.options.query?.uri === CATALOG_URIS.icd10gm)).toHaveLength(1);
        expect(calls.filter((call) => !call.options.query?.uri)).toHaveLength(1);

        await lookupCatalog(dip, 'atc', ['Sotorasib']);

        const atc = calls.find((call) => call.options.query?.uri === CATALOG_URIS.atc);

        expect(atc?.options.query?.version).toBe('2026');
    });
});
