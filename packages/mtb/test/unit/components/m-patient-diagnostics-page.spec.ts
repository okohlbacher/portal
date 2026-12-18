import { describe, expect, it } from 'vitest';
import DiagnosticsPage from '../../../src/runtime/pages/query/[id]/patients/[patientId]/diagnostics.vue';
import type { PatientRecord } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';

const reference = { id: 'p-1' };
const record = {
    patient: { id: 'p-1', gender: { code: 'female' } },
    episodesOfCare: [],
    guidelineTherapies: [],
    guidelineProcedures: [],
    performanceStatus: [],
    ngsReports: [{
        id: 'r-1',
        issuedOn: '2026-01-18',
        patient: reference,
        specimen: reference,
        metadata: [],
        type: { code: 'panel', display: 'Panel' },
        results: {
            simpleVariants: [],
            copyNumberVariants: [],
            dnaFusions: [{
                id: 'f-1',
                patient: reference,
                fusionPartner5prime: {
                    gene: { code: 'x', display: 'EML4' }, 
                    chromosome: 'chr2', 
                    position: 1, 
                },
                fusionPartner3prime: {
                    gene: { code: 'y', display: 'ALK' }, 
                    chromosome: 'chr2', 
                    position: 2, 
                },
                reportedNumReads: 10,
            }],
            rnaFusions: [],
            rnaSeqs: [],
        },
    }],
} as unknown as PatientRecord;

describe('MTB record diagnostics', () => {
    it('shows counts in the NGS section headers, expands non-empty sections and states empty ones', () => {
        const { wrapper } = mountModuleComponent(DiagnosticsPage, { entity: { id: 'q-1' }, record });
        const headings = wrapper.findAll('h3').map((item) => item.text());
        const text = wrapper.text().replace(/\s+/g, ' ');

        expect(headings).toEqual(expect.arrayContaining(['SNV (0)', 'CNV (0)', 'DNA-Fusionen (1)', 'RNA-Fusionen (0)']));
        expect(text).toContain('Keine SNV berichtet.');
        expect(text).toContain('Keine CNV berichtet.');
        expect(text).toContain('Keine RNA-Fusionen berichtet.');
        expect(text).toContain('EML4');
        expect(text).toContain('18.01.2026');
        expect(text).not.toContain('2026-01-18');

        const toggle = wrapper.get('button[aria-label="DNA-Fusionen (1)"]');

        expect(toggle.attributes('aria-expanded')).toBe('true');
    });
});

describe('MTB record diagnostics, German values', () => {
    function withResults(extra: Record<string, unknown>, specimens?: unknown[]) {
        const copy = structuredClone(record) as PatientRecord & Record<string, unknown>;

        copy.ngsReports![0]!.results = { ...copy.ngsReports![0]!.results, ...extra } as never;

        if (specimens) {
            copy.specimens = specimens as never;
        }

        return copy;
    }

    it('hides empty chromosome labels and shows CNV types in German', () => {
        const { wrapper } = mountModuleComponent(DiagnosticsPage, {
            entity: { id: 'q-1' },
            record: withResults({
                simpleVariants: [{
                    id: 's-1',
                    patient: reference,
                    gene: { code: 'HGNC:1', display: 'KRAS' },
                    chromosome: { code: '', display: '' },
                    proteinChange: 'p.G12C',
                    readDepth: 100,
                    allelicFrequency: 0.5,
                    refAllele: 'G',
                    altAllele: 'T',
                }],
                copyNumberVariants: [{
                    id: 'c-1',
                    patient: reference,
                    chromosome: { code: 'chr7' },
                    type: { code: 'high-level-gain', display: 'High-level-gain' },
                    reportedAffectedGenes: [{ code: 'HGNC:2', display: 'MET' }],
                }],
            }),
        });
        const text = wrapper.text().replace(/\s+/g, ' ');

        expect(text.match(/Chromosom/g)).toHaveLength(3); // CNV chr7 plus two fusion partners
        expect(text).toContain('Chromosom chr7');
        expect(text).toContain('Art hochgradige Amplifikation');
        expect(text).not.toContain('High-level-gain');
    });

    it('formats percentages in German and names the sample instead of its UUID', () => {
        const uuid = '0339e3f8-efb9-5b6c-b8ad-f77fbd6b082e';
        const copy = withResults({ tumorCellContent: { value: 0.7 } }, [{
            id: uuid,
            patient: reference,
            diagnosis: reference,
            type: { code: 'fresh-tissue', display: 'Frischgewebe' },
            collection: {
                date: '2026-01-05', 
                method: { code: 'biopsy' }, 
                localization: { code: 'primary-tumor' }, 
            },
        }]);

        copy.ngsReports![0]!.specimen = { id: uuid } as never;

        const text = mountModuleComponent(DiagnosticsPage, { entity: { id: 'q-1' }, record: copy }).wrapper.text().replace(/\s+/g, ' ');

        expect(text).toContain('Tumorzellgehalt 70 %');
        expect(text).not.toContain('70.00%');
        expect(text).toContain('Probe Frischgewebe, entnommen 05.01.2026');
        expect(text).not.toContain(uuid);
    });

    it('labels an unresolvable sample reference as an internal id', () => {
        const copy = withResults({});

        copy.ngsReports![0]!.specimen = { id: '0339e3f8-efb9-5b6c-b8ad-f77fbd6b082e' } as never;

        const { wrapper } = mountModuleComponent(DiagnosticsPage, { entity: { id: 'q-1' }, record: copy });
        const sample = wrapper.findAll('span').find((node) => node.text().startsWith('interne ID'))!;

        expect(sample.text()).toBe('interne ID 0339e3f8');
        expect(sample.attributes('title')).toBe('0339e3f8-efb9-5b6c-b8ad-f77fbd6b082e');
    });

    it('lets the fusion partner headings override the global heading colour (dark-mode contrast)', () => {
        const { wrapper } = mountModuleComponent(DiagnosticsPage, { entity: { id: 'q-1' }, record });

        expect(wrapper.findAll('h4').map((item) => item.classes())).toEqual([
            expect.arrayContaining(['text-fg!']),
            expect.arrayContaining(['text-fg!']),
        ]);
    });
});
