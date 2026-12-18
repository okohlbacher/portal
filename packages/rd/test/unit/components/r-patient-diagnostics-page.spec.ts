import { flushPromises } from '@vue/test-utils';
import { Suspense, defineComponent, h } from 'vue';
import { describe, expect, it } from 'vitest';
import DiagnosticsPage from '../../../src/runtime/pages/query/[id]/patients/[patientId]/diagnostics.vue';
import type { PatientRecord } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';

function createRecord(conclusion: unknown): PatientRecord {
    return {
        patient: { id: 'p-1', gender: { code: 'female' } },
        episodesOfCare: [],
        diagnoses: [],
        hpoTerms: [],
        ngsReports: [{
            id: 'n-1',
            issuedOn: '2026-11-01',
            type: { code: 'exome', display: 'Exome' },
            sequencingInfo: { platform: { code: 'other', display: 'Other' }, kit: 'Kit' },
            conclusion,
            results: {},
        }],
    } as unknown as PatientRecord;
}

async function render(record: PatientRecord) {
    const component = defineComponent({ setup: () => () => h(Suspense, null, { default: () => h(DiagnosticsPage, { entity: { id: 'q-1' }, record }) }) });
    const { wrapper } = mountModuleComponent(component);

    await flushPromises();

    return wrapper.text().replace(/\s+/g, ' ');
}

describe('RD record diagnostics', () => {
    it('shows a conclusion sent as a bare code in German', async () => {
        const text = await render(createRecord({ code: 'unclear-variant-in-disease', system: 'dnpm-dip/rd/diagnostics/conclusion' }));

        expect(text).toContain('Schlussfolgerung unklare Variante bei genetischer Erkrankung');
        expect(text).not.toContain('unclear-variant-in-disease');
        expect(text).toContain('Art Exom');
        expect(text).toContain('Sequenzierplattform Sonstige');
    });

    it('keeps a German display the backend sends', async () => {
        const text = await render(createRecord({ code: 'unclear-variant-in-disease', display: 'Unklare Variante in genetischer Erkrankung' }));

        expect(text).toContain('Schlussfolgerung Unklare Variante in genetischer Erkrankung');
    });
});
