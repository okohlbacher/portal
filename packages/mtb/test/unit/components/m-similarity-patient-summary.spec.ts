import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { DFact, formatDate } from '@dnpm-dip/vue';
import type { VueWrapper } from '@vue/test-utils';
import MSimilarityPatientSummary from '../../../src/runtime/components/core/similarity/MSimilarityPatientSummary.vue';
import { mountModuleComponent } from '../../utils';
import view from '@similarity-fixtures/mtb-index-patient.json';
import result from '@similarity-fixtures/mtb-search-result.json';
import toy from '@similarity-fixtures/mtb-search-result-toy.json';

enableAutoUnmount(afterEach);

function summaryValues(wrapper: VueWrapper) {
    return Object.fromEntries(wrapper.findAllComponents(DFact).map((fact) => [
        fact.props('label'),
        fact.text().slice(fact.props('label').length).trim(),
    ]));
}

describe('MSimilarityPatientSummary', () => {
    it.each(['2026-07', '2026-07-04'])('should keep the compact response and date together at %s precision', (date) => {
        const summary = {
            ...view.patient,
            bestResponse: { response: { code: 'PR', display: 'Partielle Remission' }, date },
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary, variant: 'compact' });
        const group = wrapper.get('[role=group][aria-label="Patientenzusammenfassung"]');
        const pair = Array.from(group.element.querySelectorAll('*')).find((element) => element.textContent === `PR (${formatDate(date)})`)!;

        expect(pair).toBeDefined();
        expect(pair.childElementCount).toBe(0);
        expect(pair.classList.contains('whitespace-nowrap')).toBe(true);
        expect(pair.classList.contains('inline-block')).toBe(true);
        expect(group.text()).toContain(`Bestes Ansprechen: PR (${formatDate(date)}) ·`);
    });

    it.each(['compact', 'full'])('should show month precision and response codes in the %s summary', (variant) => {
        const summary = {
            ...view.patient,
            bestResponse: { response: { code: 'SD', display: 'Stable Disease' }, date: '2026-07' },
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary, variant });

        expect(wrapper.text()).toContain(variant === 'compact' ? 'SD (07.2026)' : 'SD · 07.2026');
        expect(wrapper.text()).not.toContain('07/2026');
        expect(wrapper.findAll('[title]').some((node) => node.attributes('title').includes('Stable Disease'))).toBe(true);
    });

    it('should fall back to sex and vital status codes in compact and full summaries', () => {
        const summary = {
            ...view.patient,
            sex: { code: 'female', display: '' },
            vitalStatus: { code: 'alive', display: '' },
        };

        for (const variant of ['compact', 'full']) {
            const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary, variant });

            expect(wrapper.text()).toContain('female');
            expect(wrapper.text()).toContain('alive');
        }
    });

    it.each(['compact', 'full', 'compare'] as const)('should omit the undefined evidence code in %s summaries', (variant) => {
        const summary = {
            ...view.patient,
            lastRecommendation: {
                issuedOn: '2025-03-01',
                medications: [{ code: 'L01XX41', display: 'Eribulin' }],
                levelOfEvidence: 'undefined',
            },
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, {
            summary,
            candidate: summary,
            variant,
        });

        expect(wrapper.text()).not.toContain('undefined');
        expect(wrapper.text()).toContain('Eribulin');

        if (variant === 'compact') {
            expect(wrapper.get('p').attributes('title')).not.toContain('Evidenzgrad:');
            expect(wrapper.text()).toContain('Empfehlung (höchste Prio.): Eribulin ·');
        } else if (variant === 'full') {
            expect(summaryValues(wrapper).Evidenzgrad).toBe('');
        } else {
            const evidenceRow = wrapper.findAll('[role=row]').find((row) => row.get('[role=rowheader]').text() === 'Evidenzgrad')!;

            expect(evidenceRow.findAll('[role=cell]').map((cell) => cell.text())).toEqual(['', '', '']);
        }

        expect(wrapper.text()).not.toContain('()');
    });

    it.each([false, true])('should keep a defined comparison grade when the other grade is undefined (%s)', (candidateMissing) => {
        const defined = result.results[0].summary;
        const missing = {
            ...defined,
            lastRecommendation: { ...defined.lastRecommendation!, levelOfEvidence: 'undefined' },
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, {
            summary: candidateMissing ? defined : missing,
            candidate: candidateMissing ? missing : defined,
            variant: 'compare',
        });
        const row = wrapper.findAll('[role=row]').find((entry) => entry.get('[role=rowheader]').text() === 'Evidenzgrad')!;

        expect(row.findAll('[role=cell]').map((cell) => cell.text())).toEqual(candidateMissing ? ['m1A', '', ''] : ['', 'm1A', '']);
        expect(row.text()).not.toContain('undefined');
        expect(row.text()).not.toContain('–');
    });

    it.each([view.patient, ...result.results.map((row) => row.summary), ...toy.results.map((row) => row.summary)])('should render contract summary %#', (summary) => {
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary });

        expect(wrapper.text()).toContain(String(summary.ageYears));
        expect(wrapper.text()).toContain(summary.sex.display);
        expect(wrapper.text()).toContain(summary.vitalStatus.display);
        expect(wrapper.text()).toContain(summary.mainDiagnosis!.code);
        expect(wrapper.text()).toContain('–');
    });

    it.each([null, 'Musterlingen'])('should map every first-row contract field with site %s', (managingSite) => {
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary: { ...result.results[0].summary, managingSite } });

        expect(summaryValues(wrapper)).toEqual({
            'Alter bei Diagnose': '58 Jahre',
            Geschlecht: 'Weiblich',
            Vitalstatus: 'Lebend',
            Standort: managingSite ?? '–',
            Hauptdiagnose: 'C34.3 · Bösartige Neubildung: Unterlappen (-Bronchus)',
            'Letzte Empfehlung (höchste Priorität)': '10.03.2025 · Sotorasib',
            Evidenzgrad: 'm1A',
            'Bestes Ansprechen': 'PR · 02.07.2025',
        });
    });

    it('should render recommendation, evidence and response', () => {
        const summary = {
            ...view.patient,
            lastRecommendation: {
                issuedOn: '2025-03-01',
                medications: [{ code: 'A', display: 'Medikament A' }],
                levelOfEvidence: null,
            },
            bestResponse: { response: { code: 'PR', display: 'Partielle Remission' }, date: '2025-04-02' },
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary });

        expect(wrapper.text()).toContain('01.03.2025 · Medikament A');
        expect(wrapper.text()).toContain('PR · 02.04.2025');
        expect(wrapper.find('[title="Partielle Remission"]').exists()).toBe(true);
        expect(summaryValues(wrapper).Evidenzgrad).toBe('–');
    });

    it('should show dashes for nullable MTB fields', () => {
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, {
            summary: {
                ...view.patient,
                ageYears: null,
                mainDiagnosis: null,
            },
        });

        expect(Object.values(summaryValues(wrapper))).toEqual([
            '–',
            'Weiblich',
            'Lebend',
            '–',
            '–',
            '–',
            '–',
            '–',
        ]);
    });

    it.each([null, {}, { ...view.patient, ageYears: 'invalid' }])('should use a neutral placeholder for invalid data %#', (summary) => {
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary });

        expect(wrapper.text()).toBe('Zusammenfassung nicht verfügbar');
        expect(wrapper.find('dl').exists()).toBe(false);
    });

    it('should pair every full patient fact in one comparison row', () => {
        const candidate = result.results[0].summary;
        const indexFacts = mountModuleComponent(MSimilarityPatientSummary, { summary: view.patient }).wrapper;
        const candidateFacts = mountModuleComponent(MSimilarityPatientSummary, { summary: candidate }).wrapper;
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, {
            summary: view.patient,
            candidate,
            variant: 'compare',
        });
        const rows = wrapper.findAll('[role=row]');

        expect(rows).toHaveLength(8);

        indexFacts.findAllComponents(DFact).forEach((fact, index) => {
            const label = fact.props('label');
            const row = rows.find((entry) => entry.get('[role=rowheader]').text() === label)!;
            const cells = row.findAll('[role=cell]');

            expect(rows.filter((entry) => entry.get('[role=rowheader]').text() === label)).toHaveLength(1);
            expect(cells).toHaveLength(3);
            expect(cells[0].text()).toBe(fact.text().slice(label.length).trim());
            expect(cells[1].text()).toBe(candidateFacts.findAllComponents(DFact)[index].text().slice(label.length).trim());
        });
    });

    it.each([view.patient, ...result.results.map((row) => row.summary), {
        ...view.patient,
        ageYears: null,
        mainDiagnosis: null,
    }])('should preserve every full fact %#', (summary) => {
        const full = mountModuleComponent(MSimilarityPatientSummary, { summary }).wrapper;
        const compact = mountModuleComponent(MSimilarityPatientSummary, { summary, variant: 'compact' }).wrapper;

        for (const [label, value] of Object.entries(summaryValues(full)).filter(([, value]) => value !== '–')) {
            expect(compact.get('p').attributes('title')).toContain(`${label}: ${value}`);
        }

        if (summary.mainDiagnosis) {
            expect(compact.text().startsWith(summary.mainDiagnosis.code)).toBe(true);
        }

        expect(compact.text().includes('Empfehlung')).toBe(!!summary.lastRecommendation);
        expect(compact.text().includes('Ansprechen')).toBe(!!summary.bestResponse);
        expect(full.findAll('dl[role]')).toHaveLength(0);
    });
    it('should omit absent compact facts and retain a complete title without a trailing separator', () => {
        const summary = {
            ...view.patient,
            ageYears: null,
            managingSite: null,
            mainDiagnosis: null,
            bestResponse: null,
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary, variant: 'compact' });

        expect(wrapper.text()).not.toContain('–');
        expect(wrapper.text()).not.toContain('Ansprechen');
        expect(wrapper.get('[title]').attributes('title').trimEnd().endsWith('·')).toBe(false);
    });

    it('should mark exactly equal non-null facts as gleich', () => {
        const summary = view.patient;
        const candidate = { ...summary, managingSite: 'Anderer Standort' };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, {
            summary,
            candidate,
            variant: 'compare',
        });
        const rows = wrapper.findAll('[role=row]');

        for (const row of rows) {
            const cells = row.findAll('[role=cell]');
            const equal = cells[0].text() === cells[1].text() && cells[0].text() !== '–';

            expect(cells).toHaveLength(3);

            expect(cells[2].text()).toBe(equal ? '= gleich' : '');
            expect(cells[2].find('[aria-hidden=true]').exists()).toBe(equal);
            expect(row.get('[role=rowheader]').text()).not.toContain('gleich');
        }
    });
    it.each([
        ['Crizotinib', 'Crizotinib', true],
        ['Crizotinib', 'Margetuximab', false],
    ])('should call the evidence level of %s and %s the same only for the same drugs', (query, other, same) => {
        const recommendation = (drug: string) => ({
            issuedOn: '2026-02-15',
            medications: [{ code: drug.toLowerCase(), display: drug }],
            levelOfEvidence: 'm1A',
        });
        const summary = { ...view.patient, lastRecommendation: recommendation(query) };
        const candidate = { ...view.patient, lastRecommendation: { ...recommendation(other), issuedOn: '2024-06-28' } };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, {
            summary,
            candidate,
            variant: 'compare',
        });
        const row = wrapper.findAll('[role=row]').find((entry) => entry.get('[role=rowheader]').text() === 'Evidenzgrad')!;
        const cells = row.findAll('[role=cell]');

        expect(cells.map((cell) => cell.text())).toEqual(['m1A', 'm1A', same ? '= gleich' : '']);
    });

    it('should put the outcome facts first in the compact summary', () => {
        const summary = {
            ...view.patient,
            bestResponse: { response: { code: 'PR', display: 'Partial response' }, date: '2026-07-04' },
            lastRecommendation: {
                issuedOn: '2026-01-01',
                medications: [{ code: 'drug', display: 'Medikament' }],
                levelOfEvidence: null,
            },
            managingSite: 'Standort',
        };
        const { wrapper } = mountModuleComponent(MSimilarityPatientSummary, { summary, variant: 'compact' });
        const parts = [summary.mainDiagnosis!.code, 'PR (04.07.2026)', summary.vitalStatus.display.toLocaleLowerCase('de-DE'), 'Empfehlung (höchste Prio.):', `${summary.ageYears} J.`, summary.sex.display.toLocaleLowerCase('de-DE'), 'Standort'];
        const positions = parts.map((part) => wrapper.text().indexOf(part));

        expect(positions.every((position) => position >= 0)).toBe(true);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
    });
});
