// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { findNumbers, findUnverifiedNumbers } from '../../../../src/runtime/server/agent/numbers';

describe('findNumbers', () => {
    it('finds plain integers', () => {
        const found = findNumbers('Es gibt 12 Patienten.');

        expect(found).toHaveLength(1);
        expect(found[0]?.raw).toBe('12');
        expect(found[0]?.value).toBe(12);
    });

    it('finds German thousands separated by dot', () => {
        const found = findNumbers('Insgesamt 10.329 Patienten.');

        expect(found).toHaveLength(1);
        expect(found[0]?.raw).toBe('10.329');
        expect(found[0]?.value).toBe(10329);
    });

    it('finds German decimal comma', () => {
        const found = findNumbers('Das sind 3,0 % aller Fälle.');

        expect(found).toHaveLength(1);
        expect(found[0]?.raw).toBe('3,0');
        expect(found[0]?.value).toBe(3.0);
        expect(found[0]?.isPercent).toBe(true);
    });

    it('finds thousands separated by space', () => {
        const found = findNumbers('Etwa 1 234 Fälle insgesamt.');

        expect(found).toHaveLength(1);
        expect(found[0]?.value).toBe(1234);
    });

    it('ignores digits that are part of a code', () => {
        const found = findNumbers('Code C34 und C34.1 sowie HP:0001166 und 8140/3 und HGNC:6407.');

        expect(found).toHaveLength(0);
    });

    it('ignores HGVS notation', () => {
        const found = findNumbers('Variante c.35G>T und p.(Gly12Cys) nachgewiesen.');

        expect(found).toHaveLength(0);
    });

    it('ignores query handles', () => {
        const found = findNumbers('Siehe Abfrage q1 und q2.');

        expect(found).toHaveLength(0);
    });

    it('finds numbers alongside codes', () => {
        const found = findNumbers('C34.1 betrifft 987 Patienten, C24.3 weitere 371.');

        expect(found).toHaveLength(2);
        expect(found[0]?.value).toBe(987);
        expect(found[1]?.value).toBe(371);
    });
});

describe('findUnverifiedNumbers', () => {
    it('returns empty when all numbers match tool results', () => {
        const results = [{ count: 10329 }, { total: 12 }];
        const unverified = findUnverifiedNumbers('Es gibt 10.329 Patienten von 12.', results);

        expect(unverified).toEqual([]);
    });

    it('flags numbers not present in tool results', () => {
        const results = [{ count: 100 }];
        const unverified = findUnverifiedNumbers('Es gibt 250 Patienten.', results);

        expect(unverified).toEqual(['250']);
    });

    it('walks nested JSON values', () => {
        const results = [{ rows: [{ count: 42 }, { count: 17 }] }];
        const unverified = findUnverifiedNumbers('42 und 17 und 99.', results);

        expect(unverified).toEqual(['99']);
    });

    it('allows ±0.05 tolerance for percentages', () => {
        const results = [{ percent: 3.04 }];

        expect(findUnverifiedNumbers('Das sind 3,0 %.', results)).toEqual([]);
        expect(findUnverifiedNumbers('Das sind 3,1 %.', results)).toEqual(['3,1']);
    });

    it('requires exact match for non-percentages', () => {
        const results = [{ count: 100 }];

        expect(findUnverifiedNumbers('Genau 100.', results)).toEqual([]);
        expect(findUnverifiedNumbers('Rund 101.', results)).toEqual(['101']);
    });

    it('does not flag numbers inside codes', () => {
        const results = [{ count: 5 }];
        const unverified = findUnverifiedNumbers('C34.1 mit 5 Patienten und HGNC:6407.', results);

        expect(unverified).toEqual([]);
    });

    it('ignores digits in hyphenated names such as ICD-10-GM and ICD-O-3', () => {
        expect(findUnverifiedNumbers('Laut ICD-10-GM und ICD-O-3 sind es 5.', [{ count: 5 }])).toEqual([]);
    });

    it('keeps the percent look-ahead aligned after masked codes', () => {
        const results = [{ percent: 53.846 }, { percent: 46.154 }];
        const text = 'Mit HP:0001166 sind es 53,85 %, ohne 46,15 %.';

        expect(findUnverifiedNumbers(text, results)).toEqual([]);
    });

    it('accepts whole-number percentages rounded from tool values', () => {
        expect(findUnverifiedNumbers('Etwa 54 % der Fälle.', [{ percent: 53.846 }])).toEqual([]);
        expect(findUnverifiedNumbers('Etwa 55 % der Fälle.', [{ percent: 53.846 }])).toEqual(['55']);
    });

    it('accepts digits inside tool-result strings, e.g. age bins', () => {
        expect(findUnverifiedNumbers('Die Gruppe 35–40 Jahre ist am größten.', [{ label: '[35, 40)' }])).toEqual([]);
    });

    it('accepts numbers from the arguments of tool calls that ran', () => {
        const evidence = [{ count: 12 }, { criteria: { tmb: { min: 10 } } }];

        expect(findUnverifiedNumbers('Bei TMB ≥ 10 sind es 12 Patienten.', evidence)).toEqual([]);
    });

    it('does not take numbers from the question or from codes as evidence', () => {
        expect(findUnverifiedNumbers('Es sind 90 Fälle.', [])).toEqual(['90']);
        expect(findUnverifiedNumbers('Es gibt 6407 Patienten.', [{ code: 'HGNC:6407' }])).toEqual(['6407']);
        expect(findUnverifiedNumbers('341 Patienten haben C34.1.', [{ code: 'C34.1' }])).toEqual(['341']);
        expect(findUnverifiedNumbers('Es sind 34 Patienten.', [{ code: 'C34' }])).toEqual(['34']);
        expect(findUnverifiedNumbers('Es sind 68 Fälle.', [{ label: '6,8 %' }])).toEqual(['68']);
        expect(findUnverifiedNumbers('Es gab 987/999 Treffer.', [])).toEqual(['987', '999']);
    });

    it('checks percentages against percentage evidence only', () => {
        expect(findUnverifiedNumbers('Der Anteil beträgt 122 %.', [{ count: 122 }])).toEqual(['122']);
        expect(findUnverifiedNumbers('Betroffen sind 37 Prozent.', [{ percent: 36.8 }])).toEqual([]);
        expect(findUnverifiedNumbers('Die Häufigkeit beträgt 6.8 %.', [{ percent: 6.8 }])).toEqual([]);
    });

    it('checks digits after a lowercase hyphen', () => {
        expect(findUnverifiedNumbers('Die Top-3 Diagnosen.', [])).toEqual(['3']);
    });

    it('does not count distinct entity/alteration combinations as evidence', () => {
        expect(findUnverifiedNumbers('Es gibt 3.415 Varianten.', [{ distinctCombinations: 3415 }])).toEqual(['3.415']);
    });
});
