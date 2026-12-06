import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { DFact } from '@dnpm-dip/vue';
import RSimilarityPatientSummary from '../../../src/runtime/components/core/similarity/RSimilarityPatientSummary.vue';
import patient from '@similarity-fixtures/rd-index-patient.json';
import result from '@similarity-fixtures/rd-search-result.json';
import { mountModuleComponent } from '../../utils';

enableAutoUnmount(afterEach);

describe('RSimilarityPatientSummary', () => {
    it.each(['2026-07', '2026-07-04'])('should keep dates and code-date pairs from compact facts together at %s precision', (date) => {
        const summary = {
            ...patient.patient,
            verificationStatus: { code: 'confirmed', display: `Bestätigt (${date})` },
            managingSite: `Standort seit ${date}`,
        };
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary, variant: 'compact' });
        const group = wrapper.get('[role=group][aria-label="Patientenzusammenfassung"]');

        for (const text of [`Bestätigt (${date})`, date]) {
            const part = Array.from(group.element.querySelectorAll('*')).find((element) => element.textContent === text)!;

            expect(part).toBeDefined();
            expect(part.childElementCount).toBe(0);
            expect(part.classList.contains('whitespace-nowrap')).toBe(true);
            expect(part.classList.contains('inline-block')).toBe(true);
        }

        expect(group.text()).toContain(`Standort seit ${date}`);
    });

    it('should pair every full patient fact in one comparison row', () => {
        const candidate = result.results[0].summary;
        const indexFacts = mountModuleComponent(RSimilarityPatientSummary, { summary: patient.patient }).wrapper;
        const candidateFacts = mountModuleComponent(RSimilarityPatientSummary, { summary: candidate }).wrapper;
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, {
            summary: patient.patient,
            candidate,
            variant: 'compare',
        });
        const rows = wrapper.findAll('[role=row]');

        expect(rows).toHaveLength(7);

        indexFacts.findAllComponents(DFact).forEach((fact, index) => {
            const label = fact.props('label');
            const row = rows.find((entry) => entry.get('[role=rowheader]').text().replace(/^=\s*gleich\s*/, '') === label)!;
            const cells = row.findAll('[role=cell]');

            expect(rows.filter((entry) => entry.get('[role=rowheader]').text().replace(/^=\s*gleich\s*/, '') === label)).toHaveLength(1);
            expect(cells).toHaveLength(2);
            expect(cells[0].text().replace(/\s+/g, ' ')).toBe(fact.text().slice(label.length).trim().replace(/\s+/g, ' '));
            expect(cells[1].text().replace(/\s+/g, ' ')).toBe(candidateFacts.findAllComponents(DFact)[index].text().slice(label.length).trim().replace(/\s+/g, ' '));
        });
    });

    it('should use the first diagnosis when no Orphanet diagnosis is available', () => {
        const summary = {
            ...patient.patient,
            diagnoses: [{
                system: 'ICD10GM',
                code: 'G40.9',
                display: 'Epilepsie',
            }],
        };
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary, variant: 'compact' });

        expect(wrapper.text()).toContain('G40.9 Epilepsie');
        expect(wrapper.text()).not.toContain('ORPHA:G40.9');
        wrapper.unmount();
    });

    it.each([patient.patient, ...result.results.map((row) => row.summary)])('should render contract summaries', (summary) => {
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary });

        expect(wrapper.text()).toContain(summary.sex.display);
        expect(wrapper.text()).toContain(summary.vitalStatus.display);
        expect(wrapper.text()).toContain(summary.ageBand);
        expect(wrapper.text()).toContain(summary.verificationStatus.display);

        for (const diagnosis of summary.diagnoses) {
            expect(wrapper.text()).toContain(`${diagnosis.system === 'ORPHANET' ? 'Orphanet' : 'ICD-10-GM'}: ${diagnosis.code} – ${diagnosis.display}`);
        }

        for (const gene of summary.genes) {
            expect(wrapper.text()).toContain(gene);
        }
    });

    it('should render nullable members and several diagnoses', () => {
        const summary = {
            ...patient.patient,
            ageBand: null,
            managingSite: 'Standort A',
            verificationStatus: null,
            genes: null,
            diagnoses: [...patient.patient.diagnoses, {
                system: 'ORPHANET',
                code: 'ORPHA:1',
                display: 'Zweite Diagnose',
            }],
        };
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary });

        expect(wrapper.text()).toContain('Standort A');
        expect(wrapper.text()).toContain('Zweite Diagnose');

        const facts = Object.fromEntries(wrapper.findAllComponents(DFact).map((fact) => [fact.props('label'), fact.text().slice(fact.props('label').length).trim()]));

        expect(facts).toMatchObject({
            Altersgruppe: '–',
            Standort: 'Standort A',
            Verifikationsstatus: '–',
            Gene: '–',
        });
    });

    it.each([
        ['ageBand', 'Altersgruppe'],
        ['managingSite', 'Standort'],
        ['verificationStatus', 'Verifikationsstatus'],
        ['diagnoses', 'Diagnosen'],
        ['genes', 'Gene'],
    ])('should render the placeholder for the individual null fact %s', (field, label) => {
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary: { ...patient.patient, [field]: null } });
        const fact = wrapper.findAllComponents(DFact).find((item) => item.props('label') === label)!;

        expect(fact.text().slice(label.length).trim()).toBe('–');
    });

    it.each([
        ['ORPHANET', 'Orphanet'],
        ['ICD10GM', 'ICD-10-GM'],
        ['ALPHA_ID_SE', 'Alpha-ID-SE'],
    ])('should render the readable diagnosis system %s', (system, name) => {
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, {
            summary: {
                ...patient.patient,
                diagnoses: [{
                    system,
                    code: 'code',
                    display: 'Diagnose',
                }],
            },
        });

        expect(wrapper.text()).toContain(`${name}: code – Diagnose`);
    });

    it('should show a neutral placeholder for invalid data', () => {
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary: { sex: 'invalid' } });

        expect(wrapper.text()).toBe('Zusammenfassung nicht verfügbar');
        expect(wrapper.get('p').attributes('role')).toBeUndefined();
    });

    it('should render null diagnosis and gene lists as placeholders', () => {
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, {
            summary: {
                ...patient.patient,
                diagnoses: null,
                genes: null,
            },
        });

        expect(wrapper.text()).toContain('Diagnosen–');
        expect(wrapper.text()).toContain('Gene–');
    });

    it.each([patient.patient, ...result.results.map((row) => row.summary), {
        ...patient.patient,
        ageBand: null,
        managingSite: null,
        verificationStatus: null,
        diagnoses: null,
        genes: null,
    }])('should preserve every fact in compact summaries %#', (summary) => {
        const compact = mountModuleComponent(RSimilarityPatientSummary, { summary, variant: 'compact' }).wrapper;

        const diagnosis = summary.diagnoses?.find((d) => d.system === 'ORPHANET') ?? summary.diagnoses?.[0];

        let diagnosisCode = '–';

        if (diagnosis) {
            diagnosisCode = diagnosis.system === 'ORPHANET' ? `ORPHA:${diagnosis.code.replace('ORPHA:', '')}` : diagnosis.code;
        }

        if (diagnosis) {
            expect(compact.text().startsWith(diagnosisCode)).toBe(true);
        }

        if (summary.genes?.length) {
            expect(compact.text()).toContain(`Gene: ${summary.genes.join(', ')}`);
        } else {
            expect(compact.text()).not.toContain('Gene:');
        }

        expect(compact.get('p').attributes('title')).toContain(compact.text());
    });
    it('should omit absent compact facts and retain a complete title without a trailing separator', () => {
        const summary = {
            ...patient.patient,
            ageBand: null,
            managingSite: null,
            diagnoses: null,
            genes: null,
            verificationStatus: null,
        };
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary, variant: 'compact' });

        expect(wrapper.text()).not.toContain('–');
        expect(wrapper.text()).not.toContain('Ansprechen');
        expect(wrapper.get('[title]').attributes('title').trimEnd().endsWith('·')).toBe(false);
    });

    it('should mark exactly equal non-null facts as gleich', () => {
        const summary = patient.patient;
        const candidate = { ...summary, managingSite: 'Anderer Standort' };
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, {
            summary,
            candidate,
            variant: 'compare',
        });
        const rows = wrapper.findAll('[role=row]');

        for (const row of rows) {
            const cells = row.findAll('[role=cell]');
            const equal = cells[0].text() === cells[1].text() && cells[0].text() !== '–';

            expect(row.get('[role=rowheader]').text().includes('gleich')).toBe(equal);
            expect(row.get('[role=rowheader]').text().includes('=')).toBe(equal);
        }
    });
    it('should put the outcome facts first in the compact summary', () => {
        const summary = {
            ...patient.patient,
            diagnoses: [{
                system: 'ORPHANET',
                code: '123',
                display: 'Diagnose',
            }],
            verificationStatus: { code: 'confirmed', display: 'Bestätigt' },
            genes: ['GEN'],
        };
        const { wrapper } = mountModuleComponent(RSimilarityPatientSummary, { summary, variant: 'compact' });
        const parts = ['ORPHA:123 Diagnose', 'Bestätigt', 'Gene: GEN', summary.ageBand!];
        const positions = parts.map((part) => wrapper.text().indexOf(part));

        expect(positions.every((position) => position >= 0)).toBe(true);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
    });
});
