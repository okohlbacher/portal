import { describe, expect, it } from 'vitest';
import MPatientRecordSummary from '../../../src/runtime/components/core/MPatientRecordSummary.vue';
import { ngsCounts, summarizePatientRecord } from '../../../src/runtime/components/core/patient-record-summary';
import type { PatientRecord } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';

const reference = { id: 'p-1' };

function visible(element: Element) {
    const clone = element.cloneNode(true) as Element;

    clone.querySelectorAll('.sr-only').forEach((hidden) => hidden.remove());

    return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function createRecord(extra: Partial<PatientRecord> = {}): PatientRecord {
    return {
        patient: {
            id: 'p-1', 
            gender: { code: 'female' }, 
            birthDate: '1960-01', 
        },
        episodesOfCare: [],
        guidelineTherapies: [],
        guidelineProcedures: [],
        performanceStatus: [],
        diagnoses: [
            {
                id: 'd-2',
                patient: reference,
                recordedOn: '2026-01-02',
                code: { code: 'C78.0', display: 'Sekundäre Neubildung der Lunge' },
                type: { history: [{ value: { code: 'secondary', display: 'secondary' }, date: '2026-01-02' }] },
            },
            {
                id: 'd-1',
                patient: reference,
                recordedOn: '2026-01-01',
                code: { code: 'C34.9', display: 'Bronchus oder Lunge, nicht näher bezeichnet' },
                type: { history: [{ value: { code: 'main', display: 'main' }, date: '2026-01-01' }] },
            },
        ] as unknown as PatientRecord['diagnoses'],
        ngsReports: [
            {
                id: 'r-1',
                issuedOn: '2026-01-10',
                patient: reference,
                specimen: reference,
                metadata: [],
                type: { code: 'panel', display: 'Panel' },
                results: {
                    simpleVariants: [{
                        id: 's-1', 
                        gene: { code: 'HGNC:1', display: 'KRAS' }, 
                        proteinChange: 'p.G12C', 
                        dnaChange: 'c.34G>T', 
                    }],
                    copyNumberVariants: [{
                        id: 'c-1', 
                        type: { code: 'high-level-gain' }, 
                        reportedAffectedGenes: [{ code: 'HGNC:2', display: 'MET' }], 
                    }],
                    dnaFusions: [{
                        id: 'f-1', 
                        fusionPartner5prime: { gene: { code: 'x', display: 'EML4' } }, 
                        fusionPartner3prime: { gene: { code: 'y', display: 'ALK' } }, 
                    }],
                    rnaFusions: [{
                        id: 'f-2', 
                        fusionPartner5prime: { gene: { code: 'x', display: 'EML4' } }, 
                        fusionPartner3prime: { gene: { code: 'y', display: 'ALK' } }, 
                    }],
                    rnaSeqs: [],
                    tmb: { value: { value: 2.1, unit: 'Mut/Mb' }, interpretation: { code: 'low', display: 'niedrig' } },
                },
            },
        ] as unknown as PatientRecord['ngsReports'],
        carePlans: [
            {
                id: 'cp-1', 
                patient: reference, 
                issuedOn: '2026-01-15', 
            },
            {
                id: 'cp-2', 
                patient: reference, 
                issuedOn: '2026-02-15', 
            },
        ],
        ...extra,
    };
}

describe('patient record summary', () => {
    it('summarizes main diagnosis, findings, TMB and last board decision', () => {
        expect(summarizePatientRecord(createRecord())).toEqual({
            diagnosis: 'C34.9 Bronchus oder Lunge, nicht näher bezeichnet',
            findings: ['EML4::ALK', 'KRAS p.G12C', 'MET Amplifikation'],
            supportingFindings: 0,
            moreFindings: 0,
            tmb: 'TMB 2,1 Mut/Mb (niedrig)',
            lastBoardDecision: '2026-02-15',
        });
    });

    it('limits the findings and counts the rest', () => {
        expect(summarizePatientRecord(createRecord(), 1)).toMatchObject({ findings: ['EML4::ALK'], moreFindings: 2 });
    });

    it('counts every NGS section', () => {
        expect(ngsCounts(createRecord().ngsReports![0]!)).toEqual({
            snv: 1,
            cnv: 1,
            dnaFusions: 1,
            rnaFusions: 1,
            rnaSeqs: 0,
        });
    });

    it('renders the summary line with German dates', () => {
        const { wrapper } = mountModuleComponent(MPatientRecordSummary, { record: createRecord() });

        expect(visible(wrapper.element)).toBe('C34.9 Bronchus oder Lunge, nicht näher bezeichnet · EML4::ALK, KRAS p.G12C, MET Amplifikation · TMB 2,1 Mut/Mb (niedrig) · letzter Beschluss 15.02.2026');
        // Screen readers get a pause between the parts; the middle dots are hidden from them.
        expect(wrapper.text().replace(/\s+/g, ' ')).toBe('C34.9 Bronchus oder Lunge, nicht näher bezeichnet · ; EML4::ALK, KRAS p.G12C, MET Amplifikation · ; TMB 2,1 Mut/Mb (niedrig) · ; letzter Beschluss 15.02.2026');
        expect(wrapper.findAll('[aria-hidden=true]').every((node) => node.text().trim() === '·')).toBe(true);
    });

    it('tells a report without alterations apart from a missing report', () => {
        const empty = createRecord({ carePlans: [] });

        empty.ngsReports![0]!.results = {
            simpleVariants: [], 
            copyNumberVariants: [], 
            dnaFusions: [], 
            rnaFusions: [], 
            rnaSeqs: [], 
        };
        expect(visible(mountModuleComponent(MPatientRecordSummary, { record: empty }).wrapper.element)).toContain('keine Alterationen berichtet · kein Beschluss');
        expect(mountModuleComponent(MPatientRecordSummary, { record: createRecord({ ngsReports: [] }) }).wrapper.text()).toContain('kein NGS-Bericht');
    });

    it('puts the alterations the latest recommendations rest on first, by recommendation priority', () => {
        const record = createRecord();

        record.carePlans = [
            {
                id: 'cp-old',
                patient: reference,
                issuedOn: '2025-01-01',
                medicationRecommendations: [{
                    id: 'm-old', 
                    patient: reference, 
                    priority: { code: '1' }, 
                    issuedOn: '2025-01-01', 
                    medication: [], 
                    supportingVariants: [{ variant: { id: 'f-1' } }],
                }],
            },
            {
                id: 'cp-new',
                patient: reference,
                issuedOn: '2026-02-15',
                medicationRecommendations: [
                    {
                        id: 'm-2', 
                        patient: reference, 
                        priority: { code: '2' }, 
                        issuedOn: '2026-02-15', 
                        medication: [], 
                        supportingVariants: [{ variant: { id: 's-1' } }],
                    },
                    {
                        id: 'm-1', 
                        patient: reference, 
                        priority: { code: '1' }, 
                        issuedOn: '2026-02-15', 
                        medication: [], 
                        supportingVariants: [{ variant: { id: 'c-1' } }],
                    },
                ],
            },
        ] as unknown as PatientRecord['carePlans'];

        expect(summarizePatientRecord(record)).toMatchObject({
            findings: ['MET Amplifikation', 'KRAS p.G12C', 'EML4::ALK'],
            supportingFindings: 2,
        });
        expect(summarizePatientRecord(record, 1)).toMatchObject({
            findings: ['MET Amplifikation'], 
            supportingFindings: 1, 
            moreFindings: 2, 
        });

        const { wrapper } = mountModuleComponent(MPatientRecordSummary, { record });

        // Two visible groups: only the supporting variants carry the "Grundlage" label.
        expect(visible(wrapper.get('[data-supporting]').element)).toBe('Grundlage der letzten Empfehlung: MET Amplifikation, KRAS p.G12C');
        expect(visible(wrapper.get('[data-other]').element)).toBe('weitere Befunde: EML4::ALK');
        expect(visible(wrapper.element)).toContain('Grundlage der letzten Empfehlung: MET Amplifikation, KRAS p.G12C · weitere Befunde: EML4::ALK · TMB');
        expect(wrapper.text()).toContain('KRAS p.G12C · ; weitere Befunde');
        expect(wrapper.find('.sr-only').text()).not.toContain('Grundlage');
    });

    it('marks only variants referenced by the latest care plan as its basis (fusion supports, SNVs are passengers)', () => {
        const record = createRecord();

        record.carePlans = [{
            id: 'cp-1',
            patient: reference,
            issuedOn: '2026-03-09',
            medicationRecommendations: ['1', '2', '3'].map((priority) => ({
                id: `m-${priority}`,
                patient: reference,
                priority: { code: priority },
                issuedOn: '2026-03-09',
                medication: [],
                supportingVariants: [{ variant: { id: 'f-1' } }],
            })),
        }] as unknown as PatientRecord['carePlans'];

        const { wrapper } = mountModuleComponent(MPatientRecordSummary, { record });

        expect(visible(wrapper.get('[data-supporting]').element)).toBe('Grundlage der letzten Empfehlung: EML4::ALK');
        expect(visible(wrapper.get('[data-other]').element)).toBe('weitere Befunde: KRAS p.G12C, MET Amplifikation');
    });

    it('shows no "Grundlage" label when the latest care plan references no variant', () => {
        const { wrapper } = mountModuleComponent(MPatientRecordSummary, { record: createRecord() });

        expect(wrapper.find('[data-supporting]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Grundlage');
        expect(wrapper.text()).not.toContain('weitere Befunde');
    });

    it('leaves out a TMB of 0 without interpretation, and keeps the record\'s own interpretation', () => {
        const record = createRecord();

        record.ngsReports![0]!.results.tmb = { value: { value: 0, unit: 'Mutations per megabase' } } as never;
        expect(summarizePatientRecord(record).tmb).toBeUndefined();

        record.ngsReports![0]!.results.tmb = { value: { value: 0 }, interpretation: { code: 'low', display: 'Niedrig' } } as never;
        expect(summarizePatientRecord(record).tmb).toBe('TMB 0 Mut/Mb (niedrig)');

        record.ngsReports![0]!.results.tmb = { value: { value: 6.85 }, interpretation: { code: 'intermediate' } } as never;
        expect(summarizePatientRecord(record).tmb).toBe('TMB 6,9 Mut/Mb (mittel)');
    });

    it('shows the TMB unit in German', () => {
        const record = createRecord();

        record.ngsReports![0]!.results.tmb = { value: { value: 2.9, unit: 'Mutations per megabase' } } as never;
        expect(summarizePatientRecord(record).tmb).toBe('TMB 2,9 Mut/Mb');
    });
});
