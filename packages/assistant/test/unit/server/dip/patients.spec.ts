// @vitest-environment node
import { describe, expect, it } from 'vitest';
import mtbRecord from '../../../fixtures/mtb/patient-record.json';
import rdRecord from '../../../fixtures/rd/patient-record.json';
import { findUnverifiedNumbers } from '../../../../src/runtime/server/agent/numbers';
import { RECORD_SUMMARY_MAX_BYTES, summarizeRecord } from '../../../../src/runtime/server/dip/patients';

type Json = Record<string, any>;

const PSEUDONYM = 'PSN-TUE-0815-ab';
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function bytes(value: unknown): number {
    return new TextEncoder().encode(JSON.stringify(value)).length;
}

function uuid(n: number): string {
    return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function day(year: number, index: number): string {
    return `${year}-${String((index % 12) + 1).padStart(2, '0')}-15`;
}

function gene(symbol: string) {
    return {
        code: `HGNC:${symbol}`,
        display: symbol,
        system: 'https://www.genenames.org/',
    };
}

function mtb(extra: Json): Json {
    return {
        patient: { id: PSEUDONYM, gender: { code: 'female' } },
        diagnoses: [{
            id: 'diag-0001',
            recordedOn: '2024-01-10',
            code: { code: 'C34.1' },
        }],
        ...extra,
    };
}

/** 4 NGS reports with 45 SNVs and 30 CNVs each, 6 care plans with 4 notes each; dates deliberately out of order. */
function largeRecord(): Json {
    let n = 0;
    const years = [2022, 2025, 2023, 2024];

    const ngsReports = years.map((year) => ({
        id: uuid(++n),
        issuedOn: `${year}-06-01`,
        type: { code: 'panel' },
        results: {
            simpleVariants: Array.from({ length: 45 }, (_, i) => ({
                id: uuid(1000 + year * 100 + i),
                patient: { id: PSEUDONYM },
                gene: gene(`G${year}S${i}`),
                dnaChange: `c.${i + 100}A>T`,
                proteinChange: `p.Ala${i + 100}Thr`,
                allelicFrequency: 0.05 + i / 100,
                interpretation: i === 40 ? { code: '5' } : undefined,
            })),
            copyNumberVariants: Array.from({ length: 30 }, (_, i) => ({
                id: uuid(5000 + year * 100 + i),
                reportedAffectedGenes: [gene(`C${year}N${i}`)],
                type: { code: i === 29 ? 'high-level-gain' : 'low-level-gain' },
                totalCopyNumber: 3,
            })),
            tmb: { value: { value: 7.894 }, interpretation: { code: 'intermediate' } },
        },
    }));

    const carePlans = [2021, 2026, 2022, 2025, 2023, 2024].map((year, i) => ({
        id: `CP-${year}-778899`,
        issuedOn: day(year, i),
        boardType: { code: 'therapy-board' },
        medicationRecommendations: [{
            id: uuid(++n),
            priority: { code: '1' },
            medication: [{ code: 'L01XX', display: `Drug ${year}` }],
            // Cites SNV 3 of the 2025 report, which has no interpretation and a low VAF.
            supportingVariants: [{ variant: { id: uuid(1000 + 2025 * 100 + 3) }, display: `SNV G2025S3 p.Ala103Thr (${year})` }],
        }],
        notes: Array.from({ length: 4 }, (_, k) => `Board ${year} Notiz ${k}: Fall ${PSEUDONYM} (${uuid(9000 + k)}) wie besprochen. ${'Ausführlicher Text. '.repeat(10)}`),
    }));

    return mtb({
        diagnoses: [{
            id: 'diag-0001',
            recordedOn: '2021-03-01',
            code: { code: 'C34.1', display: 'Oberlappen' },
            type: { history: [{ value: { code: 'main' }, date: '2021-03-01' }] },
        }],
        ngsReports,
        carePlans,
        systemicTherapies: Array.from({ length: 8 }, (_, i) => ({
            history: [{
                id: `th-${i}`,
                therapyLine: i + 1,
                recordedOn: `${2018 + i}-01-01`,
                status: { code: 'stopped' },
                medication: [{ code: 'L01', display: `Line ${i + 1} drug` }],
                period: { start: `${2018 + i}-01-01` },
            }],
        })),
    });
}

describe('summarizeRecord', () => {
    it('keeps numbers as JSON numbers and dates as ISO strings', () => {
        const summary = summarizeRecord('mtb', mtbRecord);
        const report = summary.ngs[0];

        expect(report.issuedOn).toBe('2026-01-24');
        expect(report.tmb).toEqual({
            value: 4.89,
            unit: 'mut/Mb',
            interpretation: 'low',
        });
        expect(report.snv).toContainEqual({
            gene: 'TP53',
            change: 'p.Cys135Phe',
            vaf: 0.5135,
        });
        expect(report.snv).toContainEqual({
            gene: 'TERT',
            change: 'c.-124C>T',
            vaf: 0.4121,
        });
        expect(summary.histology[0]).toMatchObject({ issuedOn: '2026-01-10', tumorCellContent: 0.7 });
        expect(JSON.stringify(summary)).not.toMatch(/VAF|mut\/Mb [a-z]/);
    });

    it('puts the variant a recommendation cites and pathogenic variants first', () => {
        const summary = summarizeRecord('mtb', mtbRecord);

        expect(summary.ngs[0].snv[0]).toEqual({
            gene: 'VHL',
            change: 'p.Ser183Ter',
            vaf: 0.5777,
            clinVar: 'Likely pathogenic',
        });
    });

    it('keeps the stable section keys and never returns ids or the pseudonym', () => {
        const mtbSummary = summarizeRecord('mtb', mtbRecord);
        const rdSummary = summarizeRecord('rd', rdRecord);

        expect(Object.keys(mtbSummary)).toEqual(['demographics', 'diagnoses', 'histology', 'ngs', 'carePlans']);
        expect(Object.keys(rdSummary)).toEqual(['demographics', 'diagnoses', 'hpoTerms', 'ngs', 'carePlans']);
        expect(rdSummary.ngs[0].smallVariants[0]).toMatchObject({ genes: 'KMT2D', acmgClass: '3' });

        for (const [summary, record] of [[mtbSummary, mtbRecord], [rdSummary, rdRecord]] as const) {
            const text = JSON.stringify(summary);

            expect(text).not.toContain(record.patient.id);
            expect(text).not.toContain('"id"');
            expect(text).not.toMatch(UUID_PATTERN);
        }
    });

    it('reads the missing-recommendation reason from recommendationsMissingReason', () => {
        const summary = summarizeRecord('mtb', mtb({
            carePlans: [{
                id: 'cp-0001',
                issuedOn: '2025-02-01',
                recommendationsMissingReason: { code: 'no-target', display: 'Keine Therapeutische Konsequenz' },
                noSequencingPerformedReason: { code: 'non-genetic-cause' },
                statusReason: { code: 'ignored' },
            }],
        }));

        expect(summary.carePlans[0]).toEqual({
            issuedOn: '2025-02-01',
            recommendationsMissingReason: 'Keine Therapeutische Konsequenz (no-target)',
            noSequencingPerformedReason: 'non-genetic-cause',
        });
    });

    it('maps study inclusions as histories of study references', () => {
        const summary = summarizeRecord('mtb', mtb({
            studyInclusions: [{
                history: [
                    {
                        id: 'si-0001',
                        recordedOn: '2025-05-01',
                        study: [
                            {
                                id: 'NCT01234567',
                                system: 'NCT',
                                display: 'KRYSTAL-1',
                            },
                            { id: uuid(77), system: 'DRKS' },
                        ],
                        status: { code: 'stopped', display: 'Abgebrochen' },
                        statusReason: { code: 'toxicity', display: 'Toxizität' },
                        period: { start: '2025-01-10', end: '2025-04-30' },
                    },
                    {
                        id: 'si-0001',
                        recordedOn: '2025-01-10',
                        study: [{
                            id: 'NCT01234567',
                            system: 'NCT',
                            display: 'KRYSTAL-1',
                        }],
                        status: { code: 'ongoing' },
                        period: { start: '2025-01-10' },
                    },
                ],
            }],
        }));

        expect(summary.studyInclusions).toEqual([{
            study: 'KRYSTAL-1 (NCT01234567)',
            status: 'Abgebrochen (stopped)',
            statusReason: 'Toxizität (toxicity)',
            period: { start: '2025-01-10', end: '2025-04-30' },
        }]);
    });

    it('reports TNM, type and grading from the latest history entry by date, not by position', () => {
        const summary = summarizeRecord('mtb', mtb({
            diagnoses: [{
                id: 'diag-0001',
                recordedOn: '2023-01-05',
                code: { code: 'C34.1' },
                type: {
                    history: [
                        { value: { code: 'main' }, date: '2024-02-01' },
                        { value: { code: 'secondary' }, date: '2023-01-05' },
                    ],
                },
                grading: {
                    history: [
                        { date: '2024-02-01', codes: [{ code: '3' }] },
                        { date: '2023-01-05', codes: [{ code: '1' }] },
                    ],
                },
                staging: {
                    history: [
                        {
                            date: '2024-02-01',
                            method: { code: 'pathologic' },
                            tnmClassification: {
                                tumor: { code: 'T2a', system: 'UICC' },
                                nodes: { code: 'N1', system: 'UICC' },
                                metastasis: { code: 'M1b', system: 'UICC' },
                            },
                        },
                        {
                            date: '2023-01-05',
                            method: { code: 'clinical' },
                            tnmClassification: {
                                tumor: { code: 'T1' },
                                nodes: { code: 'N0' },
                                metastasis: { code: 'M0' },
                            },
                            otherClassifications: [{ code: 'local' }],
                        },
                    ],
                },
            }],
        }));

        expect(summary.diagnoses[0]).toMatchObject({
            main: true,
            grading: '3',
            staging: {
                date: '2024-02-01',
                method: 'pathologic',
                tnm: {
                    tumor: 'T2a',
                    nodes: 'N1',
                    metastasis: 'M1b',
                },
            },
        });
        expect(summary.diagnoses[0].staging.other).toBeUndefined();
    });

    it('keeps IHC scores as numbers and codings', () => {
        const summary = summarizeRecord('mtb', mtb({
            ihcReports: [{
                id: 'ihc-0001',
                issuedOn: '2024-03-01',
                results: {
                    proteinExpression: [{
                        id: 'pe-0001',
                        protein: gene('CD274'),
                        value: { code: 'exp', display: 'Exprimiert' },
                        tpsScore: 80,
                        cpsScore: 85,
                        icScore: { code: '2', display: '>= 5%' },
                        tcScore: { code: '5', display: '>= 50%' },
                    }],
                    msiMmr: [{
                        id: 'pe-0002',
                        protein: gene('MLH1'),
                        value: { code: 'not-exp' },
                    }],
                },
            }],
        }));

        expect(summary.ihc[0]).toEqual({
            issuedOn: '2024-03-01',
            proteins: [{
                protein: 'CD274',
                value: 'Exprimiert (exp)',
                tpsScore: 80,
                cpsScore: 85,
                icScore: '>= 5% (2)',
                tcScore: '>= 50% (5)',
            }],
            msiMmr: [{ protein: 'MLH1', value: 'not-exp' }],
        });
        expect(findUnverifiedNumbers('PD-L1 (CD274) exprimiert, TPS 80 %, CPS 85.', [summary])).toEqual([]);
    });

    it('names the therapy of each response and uses the latest therapy entry by date', () => {
        const summary = summarizeRecord('mtb', mtb({
            systemicTherapies: [
                {
                    history: [{
                        id: 'therapy-a',
                        therapyLine: 1,
                        recordedOn: '2023-01-01',
                        status: { code: 'completed' },
                        medication: [{ code: 'L01XA02', display: 'Carboplatin' }, { code: 'L01BA04', display: 'Pemetrexed' }],
                        period: { start: '2023-01-01', end: '2023-06-30' },
                    }],
                },
                {
                    history: [
                        {
                            id: 'therapy-b',
                            therapyLine: 2,
                            recordedOn: '2024-01-01',
                            status: { code: 'ongoing' },
                            medication: [{ code: 'L01XX73', display: 'Sotorasib' }],
                            period: { start: '2024-01-01' },
                        },
                        {
                            id: 'therapy-b',
                            therapyLine: 2,
                            recordedOn: '2024-09-01',
                            status: { code: 'stopped' },
                            statusReason: { code: 'progression', display: 'Progression' },
                            medication: [{ code: 'L01XX73', display: 'Sotorasib' }],
                            period: { start: '2024-01-01', end: '2024-08-31' },
                        },
                    ],
                },
            ],
            responses: [
                {
                    id: 'resp-0001',
                    therapy: { id: 'therapy-a', type: 'MTBSystemicTherapy' },
                    effectiveDate: '2023-04-01',
                    value: { code: 'PR' },
                },
                {
                    id: 'resp-0002',
                    therapy: { id: 'therapy-b', type: 'MTBSystemicTherapy' },
                    effectiveDate: '2024-08-15',
                    method: { code: 'RECIST' },
                    value: { code: 'PD' },
                },
                {
                    id: 'resp-0003',
                    therapy: { id: 'unknown-therapy' },
                    effectiveDate: '2022-01-01',
                    value: { code: 'SD' },
                },
            ],
        }));
        const text = JSON.stringify(summary);

        expect(summary.systemicTherapies[0]).toEqual({
            line: 2,
            drugs: 'Sotorasib (L01XX73)',
            status: 'stopped',
            statusReason: 'Progression (progression)',
            period: { start: '2024-01-01', end: '2024-08-31' },
        });
        expect(summary.responses).toEqual([
            {
                date: '2024-08-15',
                value: 'PD',
                method: 'RECIST',
                therapy: {
                    line: 2,
                    drugs: 'Sotorasib (L01XX73)',
                    period: { start: '2024-01-01', end: '2024-08-31' },
                },
            },
            {
                date: '2023-04-01',
                value: 'PR',
                therapy: {
                    line: 1,
                    drugs: 'Carboplatin (L01XA02) + Pemetrexed (L01BA04)',
                    period: { start: '2023-01-01', end: '2023-06-30' },
                },
            },
            { date: '2022-01-01', value: 'SD' },
        ]);
        expect(text).not.toContain('therapy-a');
        expect(text).not.toContain('therapy-b');
    });

    it('redacts notes and marks them as untrusted free text', () => {
        const summary = summarizeRecord('mtb', mtb({
            carePlans: [{
                id: 'cp-0001',
                issuedOn: '2025-02-01',
                notes: [
                    `Re-Vorstellung ${PSEUDONYM.toUpperCase()} vgl. diag-0001 und ${uuid(5)}, Rückfragen an dr.muster@klinik.example, Tel 07071 2987654.`,
                    `Fr. Muster, Station 3. ${'Langer Text '.repeat(30)}`,
                ],
            }],
        }));
        const [first, second] = summary.carePlans[0].notesUntrusted;
        const text = JSON.stringify(summary);

        expect(summary.carePlans[0].notes).toBeUndefined();
        expect(first).toBe('Re-Vorstellung [entfernt] vgl. [entfernt] und [entfernt], Rückfragen an [entfernt], Tel [entfernt] [entfernt].');
        expect(second.length).toBeLessThanOrEqual(150);
        expect(second.endsWith('…')).toBe(true);
        // Personal names cannot be recognised reliably and stay.
        expect(second).toContain('Fr. Muster');
        expect(text).not.toContain(PSEUDONYM);
        expect(text).not.toMatch(UUID_PATTERN);
        expect(text).not.toContain('@');
        expect(text).not.toMatch(/\d{6}/);
    });

    it('also redacts the pseudonym the record was requested by', () => {
        const summary = summarizeRecord('mtb', mtb({
            carePlans: [{
                id: 'cp-0001',
                issuedOn: '2025-02-01',
                notes: ['Alt-Pseudonym psn-alt-77 und PSN-TUE-0815-ab, siehe Vorbefund.'],
            }],
        }), 'PSN-ALT-77');

        expect(summary.carePlans[0].notesUntrusted).toEqual(['Alt-Pseudonym [entfernt] und [entfernt], siehe Vorbefund.']);
    });

    it('removes other patients\' pseudonyms, case numbers and id-shaped tokens from notes', () => {
        const summary = summarizeRecord('mtb', mtb({
            carePlans: [{
                id: 'cp-0001',
                issuedOn: '2025-02-01',
                notes: [
                    'Re-Vorstellung, vgl. Fall PSN-4711-ab (Fr. M., Station 3)',
                    'Fallnummer 12345, PID A-98765',
                    'Vorbefund 0006a8c9771854b1a8782c96205a6499, Q1T9PHY0 und QWERTZUP; Fall:P-0010603.',
                ],
            }],
        }));

        expect(summary.carePlans[0].notesUntrusted).toEqual([
            'Re-Vorstellung, vgl. Fall [entfernt] (Fr. M., Station 3)',
            'Fallnummer [entfernt], PID [entfernt]',
            'Vorbefund [entfernt], [entfernt] und [entfernt]; [entfernt].',
        ]);
    });

    it('keeps dates, small numbers and the codes and genes the record names in notes', () => {
        const text = 'CD274 TPS ≥50% (80 %) am 01.12.2026, C34.1; Kontrolle in 3-6 Monaten ab 03/2025, ECOG 1, TMB 7,9 mut/Mb.';
        const summary = summarizeRecord('mtb', mtb({
            ihcReports: [{
                id: 'ihc-0001',
                issuedOn: '2024-03-01',
                results: {
                    proteinExpression: [{
                        id: 'pe-0001', 
                        protein: gene('CD274'), 
                        value: { code: 'exp' }, 
                        tpsScore: 80, 
                    }], 
                },
            }],
            carePlans: [{
                id: 'cp-0001', 
                issuedOn: '2025-02-01', 
                notes: [text], 
            }],
        }));

        expect(summary.carePlans[0].notesUntrusted).toEqual([text]);
    });

    it('redacts identifiers from the demo notes', () => {
        const mtbText = JSON.stringify(summarizeRecord('mtb', mtbRecord));
        const rdText = JSON.stringify(summarizeRecord('rd', rdRecord));

        expect(mtbText).toContain('notesUntrusted');
        expect(mtbText).not.toContain('0010603');
        expect(rdText).not.toContain('31949313');
    });

    it('fits a heavily documented record into the byte budget, newest first, and counts what it left out', () => {
        const record = largeRecord();
        const summary = summarizeRecord('mtb', record);
        const text = JSON.stringify(summary);

        expect(bytes(summary)).toBeLessThanOrEqual(RECORD_SUMMARY_MAX_BYTES);
        expect(RECORD_SUMMARY_MAX_BYTES).toBeLessThan(8192);

        const reportDates = summary.ngs.map((r: Json) => r.issuedOn);

        expect(reportDates[0]).toBe('2025-06-01');
        expect(reportDates).toEqual([...reportDates].sort().reverse());
        expect(reportDates).toEqual(['2025-06-01', '2024-06-01', '2023-06-01', '2022-06-01'].slice(0, reportDates.length));
        expect(summary.ngs.length + (summary.omitted.ngs ?? 0)).toBe(4);
        expect(summary.omitted.ngs).toBeGreaterThan(0);

        let snvOmitted = 0;

        for (const report of summary.ngs) {
            expect(report.snv.length).toBeLessThanOrEqual(15);
            expect(report.snv.length + report.omitted.snv).toBe(45);
            expect(report.cnv.length + report.omitted.cnv).toBe(30);
            expect(report.tmb).toEqual({
                value: 7.894,
                unit: 'mut/Mb',
                interpretation: 'intermediate',
            });
            snvOmitted += report.omitted.snv;
        }

        expect(summary.omitted.snv).toBe(snvOmitted);

        const newest = summary.ngs[0];

        expect(newest.snv[0]).toMatchObject({ gene: 'G2025S3', change: 'p.Ala103Thr' });
        expect(newest.snv[1]).toMatchObject({ gene: 'G2025S40', clinVar: 'Pathogenic' });
        expect(newest.cnv[0]).toMatchObject({
            genes: 'C2025N29',
            type: 'high-level-gain',
            copyNumber: 3,
        });

        const planDates = summary.carePlans.map((c: Json) => c.issuedOn);

        expect(planDates[0]?.startsWith('2026')).toBe(true);
        expect(planDates).toEqual([...planDates].sort().reverse());
        expect(summary.carePlans.length + summary.omitted.carePlans).toBe(6);

        expect(summary.systemicTherapies.map((t: Json) => t.line)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);

        expect(text).not.toContain(PSEUDONYM);
        expect(text).not.toMatch(UUID_PATTERN);
        expect(text).not.toContain('778899');
        expect(text).not.toContain('"id"');
    });

    it('drops the oldest entries of the largest section as a last resort and counts them', () => {
        const hpoTerms = Array.from({ length: 200 }, (_, i) => ({
            id: uuid(i),
            recordedOn: `2020-01-${String((i % 28) + 1).padStart(2, '0')}`,
            value: { code: `HP:${String(i).padStart(7, '0')}`, display: `Term ${i} ${'x'.repeat(1000)}` },
        }));
        const summary = summarizeRecord('rd', {
            ...rdRecord,
            hpoTerms,
        });

        expect(bytes(summary)).toBeLessThanOrEqual(RECORD_SUMMARY_MAX_BYTES);
        expect(summary.hpoTerms.length).toBeGreaterThan(0);
        expect(summary.hpoTerms.length + summary.omitted.hpoTerms).toBe(200);
        expect(summary.diagnoses).toBeDefined();
        expect(summary.hpoTerms[0]).toMatch(/^Term (27|55|83|111|139|167|195) /);
    });

    it('caps RD variants by ACMG class, uses the latest therapy entry and keeps CNV types', () => {
        const smallVariants = Array.from({ length: 40 }, (_, i) => ({
            id: uuid(i),
            genes: [gene(`R${i}`)],
            cDNAChange: `c.${i}A>G`,
            acmgClass: { code: i === 33 ? '5' : '3' },
        }));
        const summary = summarizeRecord('rd', {
            ...rdRecord,
            ngsReports: [{
                id: 'ngs-0001',
                issuedOn: '2026-01-01',
                type: { code: 'genome' },
                results: {
                    smallVariants,
                    copyNumberVariants: [{
                        id: 'cnv-0001',
                        genes: [gene('DMD')],
                        type: { code: 'loss' },
                    }],
                },
            }],
            therapies: [{
                history: [
                    {
                        id: 'rd-th-1',
                        recordedOn: '2025-03-01',
                        category: { code: 'symptomatic' },
                    },
                    {
                        id: 'rd-th-1',
                        recordedOn: '2026-03-01',
                        category: { code: 'causal' },
                        period: { start: '2026-03-01' },
                    },
                ],
            }],
        });
        const report = summary.ngs[0];

        expect(report.smallVariants).toHaveLength(15);
        expect(report.smallVariants[0]).toMatchObject({ genes: 'R33', acmgClass: '5' });
        expect(report.omitted).toEqual({ smallVariants: 25 });
        expect(summary.omitted.smallVariants).toBe(25);
        expect(report.copyNumberVariants[0]).toEqual({ genes: 'DMD', type: 'loss' });
        expect(summary.therapies).toEqual([{ category: 'causal', period: { start: '2026-03-01' } }]);
    });
});
