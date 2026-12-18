import { describe, expect, it } from 'vitest';
import RPatientRecordSummary from '../../../src/runtime/components/core/RPatientRecordSummary.vue';
import { summarizePatientRecord } from '../../../src/runtime/components/core/patient-record-summary';
import type { PatientRecord } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';

function createRecord(extra: Partial<PatientRecord> = {}): PatientRecord {
    return {
        patient: {
            id: 'p-1', 
            gender: { code: 'female' }, 
            birthDate: '2016-12', 
        },
        episodesOfCare: [],
        diagnoses: [{
            id: 'd-1',
            recordedOn: '2026-11-23',
            familyControlLevel: { code: 'single-genome' },
            verificationStatus: { code: 'solved', display: 'Solved' },
            codes: [{ code: 'ORPHA:284963', display: 'Marfan-Syndrom Typ 1' }, { code: 'I117844', display: 'Marfan-Syndrom Typ 1' }],
        }],
        hpoTerms: [],
        ngsReports: [{
            id: 'n-1',
            issuedOn: '2026-11-01',
            type: { code: 'exome', display: 'Exome' },
            sequencingInfo: { platform: { code: 'other' }, kit: 'Kit' },
            results: {
                smallVariants: [
                    {
                        id: 's-2', 
                        genes: [{ code: 'HGNC:1', display: 'TTN' }], 
                        acmgClass: { code: '3', display: 'Unclear' }, 
                    },
                    {
                        id: 's-1', 
                        genes: [{ code: 'HGNC:2', display: 'FBN1' }], 
                        acmgClass: { code: '5', display: 'Pathogenic' }, 
                    },
                ],
            },
        }],
        carePlans: [{ id: 'c-1', issuedOn: '2026-10-01' }, { id: 'c-2', issuedOn: '2026-11-04' }],
        ...extra,
    } as unknown as PatientRecord;
}

describe('RD record summary', () => {
    it('summarizes diagnosis, status, genes by ACMG class and the last board decision', () => {
        expect(summarizePatientRecord(createRecord())).toEqual({
            diagnosis: 'ORPHA:284963 Marfan-Syndrom Typ 1',
            status: 'gelöst',
            genes: ['FBN1 (pathogen)', 'TTN (VUS)'],
            moreGenes: 0,
            lastBoardDecision: '2026-11-04',
        });
        expect(summarizePatientRecord(createRecord(), 1)).toMatchObject({ genes: ['FBN1 (pathogen)'], moreGenes: 1 });
    });

    it('renders one line with German dates and spoken separators', () => {
        const { wrapper } = mountModuleComponent(RPatientRecordSummary, { record: createRecord() });

        expect(wrapper.text().replace(/\s+/g, ' ')).toBe('ORPHA:284963 Marfan-Syndrom Typ 1 · ; gelöst · ; FBN1 (pathogen), TTN (VUS) · ; letzter Beschluss 04.11.2026');
    });

    it('says when there is no report or decision', () => {
        const { wrapper } = mountModuleComponent(RPatientRecordSummary, {
            record: createRecord({
                ngsReports: [],
                carePlans: [],
                diagnoses: [{
                    id: 'd', 
                    recordedOn: '2026-01-01', 
                    verificationStatus: { code: 'unsolved' }, 
                    codes: [], 
                }] as never,
            }),
        });

        expect(wrapper.text().replace(/\s+/g, ' ')).toBe('keine kodierte Diagnose · ; ungelöst · ; kein NGS-Bericht · ; kein Beschluss');
    });
});
