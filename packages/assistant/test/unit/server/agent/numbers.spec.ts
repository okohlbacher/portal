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

    it('ignores patient handles, short codes and ATC codes', () => {
        expect(findNumbers('Patient p1 (2DZWYQ), p12 (1G5RSQ), NAV0BJ und K4M2PQ erhielten L01EG02.')).toHaveLength(0);
    });

    it('does not read dates as numbers', () => {
        const found = findNumbers('Am 31.01.2026, am 2026-01-31, im Januar 2026 und 01/2026: 42 Jahre.');

        expect(found.map((n) => n.raw)).toEqual(['42']);
    });

    it('reads a dot that cannot separate thousands as a decimal point', () => {
        expect(findNumbers('VAF 0.4121')[0]?.value).toBe(0.4121);
        expect(findNumbers('VAF 0.412')[0]?.value).toBe(0.412);
        expect(findNumbers('Es sind 7.894 Fälle.')[0]?.value).toBe(7894);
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

describe('findUnverifiedNumbers in care answers', () => {
    it('verifies a German date against an ISO date in the evidence', () => {
        expect(findUnverifiedNumbers('Das MTB hat am 31.01.2026 Everolimus empfohlen.', [{ issuedOn: '2026-01-31' }])).toEqual([]);
        expect(findUnverifiedNumbers('Beschluss vom 3.1.2026.', [{ recordedOn: '2026-01-03T09:30:00Z' }])).toEqual([]);
        expect(findUnverifiedNumbers('Beschluss vom 2026-01-31.', [{ note: 'MTB am 31.01.2026' }])).toEqual([]);
    });

    it('verifies dates with German month names and month dates', () => {
        const evidence = [{ issuedOn: '2026-03-31' }];

        expect(findUnverifiedNumbers('Am 31. März 2026, am 31. Mär. 2026 und am 31. Mrz 2026.', evidence)).toEqual([]);
        expect(findUnverifiedNumbers('Am 31. März.', evidence)).toEqual([]);
        expect(findUnverifiedNumbers('Im März 2026, im Mär. 2026, 03/2026 und 2026-03.', evidence)).toEqual([]);
        expect(findUnverifiedNumbers('Seit 2026.', evidence)).toEqual([]);
    });

    it('flags a date the evidence does not have, as written', () => {
        const evidence = [{ issuedOn: '2026-01-31' }];

        expect(findUnverifiedNumbers('Am 31.02.2026.', [{ issuedOn: '2026-02-31' }])).toEqual(['31.02.2026']);
        expect(findUnverifiedNumbers('Am 30.01.2026 und am 31.01.2026.', evidence)).toEqual(['30.01.2026']);
        expect(findUnverifiedNumbers('Am 31. Januar 2025.', evidence)).toEqual(['31. Januar 2025']);
        expect(findUnverifiedNumbers('Im Februar 2026 und 02/2026.', evidence)).toEqual(['Februar 2026', '02/2026']);
        expect(findUnverifiedNumbers('Seit 2025.', evidence)).toEqual(['2025']);
    });

    it('does not let the digits of evidence dates verify numbers', () => {
        const evidence = [{ issuedOn: '2026-01-03' }];

        expect(findUnverifiedNumbers('Es gab 3 Therapielinien.', evidence)).toEqual(['3']);
        expect(findUnverifiedNumbers('ECOG 1.', evidence)).toEqual(['1']);
    });

    it('verifies a German decimal against an evidence value that rounds to it', () => {
        expect(findUnverifiedNumbers('VAF 0,41', [{ vaf: 0.4121 }])).toEqual([]);
        expect(findUnverifiedNumbers('VAF 0,41', [{ snv: ['TERT c.-124C>T VAF 0.4121'] }])).toEqual([]);
        expect(findUnverifiedNumbers('TMB 7,9 mut/Mb', [{ tmb: { value: 7.894 } }])).toEqual([]);
        expect(findUnverifiedNumbers('TMB 7,9 mut/Mb', [{ tmb: '7.894 mut/Mb hoch' }])).toEqual([]);
    });

    it('flags a decimal that does not round from the evidence', () => {
        expect(findUnverifiedNumbers('VAF 0,45', [{ vaf: 0.4121 }])).toEqual(['0,45']);
        expect(findUnverifiedNumbers('TMB 7,8 mut/Mb', [{ tmb: { value: 7.894 } }])).toEqual(['7,8']);
        expect(findUnverifiedNumbers('VAF 124', [{ snv: ['TERT c.-124C>T VAF 0.4121'] }])).toEqual(['124']);
    });

    it('verifies a percentage against a fraction times 100', () => {
        expect(findUnverifiedNumbers('VAF 41 %', [{ vaf: 0.41 }])).toEqual([]);
        expect(findUnverifiedNumbers('VAF 41 %', [{ snv: ['VHL VAF 0.4121'] }])).toEqual([]);
        expect(findUnverifiedNumbers('Tumorzellgehalt 70 %', [{ tumorCellContent: 0.7 }])).toEqual([]);
        expect(findUnverifiedNumbers('VAF 43 %', [{ vaf: 0.41 }])).toEqual(['43']);
        expect(findUnverifiedNumbers('Anteil 100 %', [{ count: 1 }])).toEqual(['100']);
    });

    it('reads a PD-L1 TPS as a percentage and as a bare score, a CPS as a score only', () => {
        const evidence = [{
            protein: 'CD274', 
            tpsScore: 80, 
            cpsScore: 85, 
        }];

        expect(findUnverifiedNumbers('PD-L1 exprimiert, TPS 80 %, CPS 85.', evidence)).toEqual([]);
        expect(findUnverifiedNumbers('PD-L1 TPS 80 Prozent.', evidence)).toEqual([]);
        expect(findUnverifiedNumbers('PD-L1 TPS 80.', evidence)).toEqual([]);
        expect(findUnverifiedNumbers('PD-L1 TPS 85 %.', evidence)).toEqual(['85']);
        expect(findUnverifiedNumbers('PD-L1 TPS 90 %.', evidence)).toEqual(['90']);
    });

    it('does not flag short codes or handles', () => {
        expect(findUnverifiedNumbers('Patient 2DZWYQ (p1) und 1G5RSQ (p2).', [])).toEqual([]);
    });

    it('flags numbers without evidence', () => {
        expect(findUnverifiedNumbers('Der Patient ist 42 Jahre alt.', [])).toEqual(['42']);
        expect(findUnverifiedNumbers('Der Patient 2DZWYQ ist 42 Jahre alt.', [{ shortId: '2DZWYQ' }])).toEqual(['42']);
    });

    it('reports dates and numbers in text order', () => {
        expect(findUnverifiedNumbers('Mit 42 Jahren am 01.02.2026 und 7 Tage später.', [])).toEqual(['42', '01.02.2026', '7']);
    });
});
