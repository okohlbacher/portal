import { describe, expect, it } from 'vitest';
import {
    acmgDisplay,
    codingDisplay,
    formatAge,
    formatDate,
    formatPercent,
    formatPeriod,
    germanDisplay,
} from '../../../src';

describe('format helpers', () => {
    it.each([
        ['2026-01-18', '18.01.2026'],
        ['2016-12', '12.2016'],
        ['2026-01-18T10:00:00Z', '18.01.2026'],
        ['unbekannt', 'unbekannt'],
        [undefined, ''],
    ])('formats %s as %s', (value, expected) => {
        expect(formatDate(value)).toBe(expected);
    });

    it('formats periods', () => {
        expect(formatPeriod({ start: '2026-01-18', end: '2026-02-03' })).toBe('18.01.2026 – 03.02.2026');
        expect(formatPeriod({ start: '2026-01-18' })).toBe('seit 18.01.2026');
        expect(formatPeriod(undefined)).toBe('');
    });

    it('translates age units', () => {
        expect(formatAge({ value: 77, unit: 'Years' })).toBe('77 Jahre');
        expect(formatAge({ value: 1, unit: 'years' })).toBe('1 Jahr');
        expect(formatAge({ value: 5, unit: 'Months' })).toBe('5 Monate');
        expect(formatAge({ value: 3, unit: 'Fortnights' })).toBe('3 Fortnights');
    });

    it.each([
        ['Heterozygous', 'heterozygot'],
        ['Homozygous', 'homozygot'],
        ['Pathogenic', 'pathogen'],
        ['Likely pathogenic', 'wahrscheinlich pathogen'],
        ['Uncertain significance', 'unklare Signifikanz (VUS)'],
        ['Unclear', 'unklare Signifikanz (VUS)'],
        ['Candidate variant', 'Kandidatenvariante'],
        ['Compound heterozygous', 'compound-heterozygot'],
        ['X-linked', 'X-chromosomal'],
        ['Recessive', 'rezessiv'],
        ['unclear-variant-in-disease', 'unklare Variante bei genetischer Erkrankung'],
        ['High-level-gain', 'hochgradige Amplifikation'],
        ['low-level-gain', 'geringgradiger Zugewinn'],
        ['Exome', 'Exom'],
        ['Genome', 'Genom'],
        ['Mutations per megabase', 'Mut/Mb'],
        ['Variant in context of patient\'s disease', 'Variante im Kontext der Erkrankung'],
        ['Something new', 'Something new'],
        [undefined, ''],
    ])('translates the backend display %s', (value, expected) => {
        expect(germanDisplay(value)).toBe(expected);
    });

    it('translates codings and plain strings alike', () => {
        expect(codingDisplay({ code: 'het', display: 'Heterozygous' })).toBe('heterozygot');
        expect(codingDisplay({ code: 'exome' })).toBe('Exom');
        expect(codingDisplay('Genome')).toBe('Genom');
        expect(codingDisplay(null)).toBe('');
    });

    it('gives the ACMG class in a long form for labels and a short form for summaries', () => {
        expect(acmgDisplay({ code: '3', display: 'Unclear' })).toBe('3 – unklare Signifikanz (VUS)');
        expect(acmgDisplay({ code: '3', display: 'Unclear' }, true)).toBe('VUS');
        expect(acmgDisplay({ code: '5', display: 'Pathogenic' })).toBe('5 – pathogen');
        expect(acmgDisplay({ code: '5', display: 'Pathogenic' }, true)).toBe('pathogen');
        expect(acmgDisplay({ code: 'x', display: 'Likely benign' })).toBe('wahrscheinlich benigne');
        expect(acmgDisplay(null)).toBe('');
    });

    it('formats fractions as German percentages', () => {
        expect(formatPercent(0.7)).toBe('70\u00a0%');
        expect(formatPercent(0.125)).toBe('12,5\u00a0%');
        expect(formatPercent(null)).toBe('');
    });
});
