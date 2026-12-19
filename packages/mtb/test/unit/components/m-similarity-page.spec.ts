import { shortId } from '@dnpm-dip/kit';
import { nextTick } from 'vue';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { DOMWrapper, enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { DSimilarityWorkspace } from '@dnpm-dip/vue';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import SimilarityPage from '../../../src/runtime/pages/similarity/[patientId].vue';
import MSimilarityPatientSummary from '../../../src/runtime/components/core/similarity/MSimilarityPatientSummary.vue';
import MSimilarityOverview from '../../../src/runtime/components/core/similarity/MSimilarityOverview.vue';
import { mountModuleComponent } from '../../utils';
import * as nuxt from '../../utils/nuxt';
import config from '@similarity-fixtures/mtb-config.json';
import view from '@similarity-fixtures/mtb-index-patient.json';
import explanation from '@similarity-fixtures/mtb-explanation-result.json';
import result from '@similarity-fixtures/mtb-search-result.json';

enableAutoUnmount(afterEach);

function echo(body : { preset : string }) {
    const preset = config.metrics[0].presets.find((p) => p.id === body.preset)!;

    return {
        ...result.request,
        preset: preset.id,
        parameters: { ...result.request.parameters, ...preset.values },
    };
}

describe('MSimilarityPage', () => {
    it.each([404, 500])('should keep the named page header and back link through configuration status %s', async (status) => {
        const { wrapper } = mountModuleComponent(SimilarityPage, {}, { 'GET /mtb/similarity/config': () => fakeResponse(status) });

        expect(wrapper.get('h1').text()).toBe('Ähnliche Patienten');
        expect(wrapper.get('a[aria-label="Zu den eigenen Fällen"]').attributes('href')).toBe('/mtb/patients');
        await flushPromises();
        expect(wrapper.get('h1').text()).toBe('Ähnliche Patienten');
        expect(wrapper.get('a[aria-label="Zu den eigenen Fällen"]').attributes('href')).toBe('/mtb/patients');
        expect(wrapper.get('main').attributes('aria-labelledby')).toBe(wrapper.get('h1').attributes('id'));
        expect(wrapper.get(status === 404 ? '[role=status]' : '[role=alert]').text()).toContain('Die Suche nach ähnlichen Patienten');
    });

    it.each([
        ['/mtb/patients?page=2', '/mtb/patients?page=2', 'Zu den eigenen Fällen'],
        ['/mtb/patientsX', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['https://outside.test/mtb/patients?page=2', '/mtb/patients', 'Zu den eigenen Fällen'],
        [undefined, '/mtb/patients', 'Zu den eigenen Fällen'],
        ['/mtb/query/q', '/mtb/query/q', 'Zur Suche'],
        ['/mtb/query/q/patients', '/mtb/query/q/patients', 'Zur Trefferliste'],
        // eslint-disable-next-line no-script-url
        ['javascript:alert(1)', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['data:text/html,test', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['//outside.test/mtb/query/q', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['/\\outside.test/mtb/query/q', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['\\\\outside.test/mtb/query/q', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['/mtb/query/q/patients/P', '/mtb/query/q/patients/P', 'Zum Patienten'],
        ['/mtb/query/../query/q/patients/P', '/mtb/query/q/patients/P', 'Zum Patienten'],
        ['/mtb/query/../../logout', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['/mtb/query/%2e%2e/%2e%2e/logout', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['https://outside.test/mtb/query/q', '/mtb/patients', 'Zu den eigenen Fällen'],
        ['/rd/query/q', '/mtb/patients', 'Zu den eigenen Fällen'],
    ])('should normalise the return path %s and label its destination', async (from, destination, label) => {
        const route = vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'MTB-Q1' }, query: { from } } as never);

        try {
            const { wrapper } = mountModuleComponent(SimilarityPage, {}, { 'GET /mtb/similarity/config': () => fakeResponse(404) });

            await flushPromises();

            const link = wrapper.findAll('a[href]').find((node) => node.text().includes(label))!;

            expect(wrapper.findAll('a[aria-label]').map((node) => node.attributes('aria-label'))).toEqual([label, label]);

            expect(link.exists()).toBe(true);
            expect(link.attributes('href')).toBe(destination);
        } finally {
            route.mockRestore();
        }
    });

    it.each([
        ['/mtb/query/q/patients/P', 'Zum Patienten'],
        ['/mtb/query/q/patients', 'Zur Trefferliste'],
        [undefined, 'Zu den eigenen Fällen'],
    ])('should render the workspace back link for %s', async (from, label) => {
        const route = vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'MTB-Q1' }, query: { from } } as never);

        try {
            const { wrapper } = mountModuleComponent(SimilarityPage, {}, {
                'GET /mtb/similarity/config': () => config,
                'GET /mtb/similarity/patients/MTB-Q1': () => view,
                'POST /mtb/similarity/searches': () => result,
            });

            await flushPromises();

            const link = wrapper.findAll('a[href]').find((node) => node.text().includes(label))!;

            expect(wrapper.findAll('a[aria-label]').map((node) => node.attributes('aria-label'))).toEqual([label, label]);

            expect(link.exists()).toBe(true);
            expect(link.attributes('href')).toBe(from ?? '/mtb/patients');
        } finally {
            route.mockRestore();
        }
    });

    it('should render the actual workspace with patient, row and overview slots', async () => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
            'GET /mtb/similarity/config': () => config,
            'GET /mtb/similarity/patients/MTB-Q1': () => view,
            'POST /mtb/similarity/searches': () => result,
            'POST /mtb/similarity/explanations': () => explanation,
        });

        await flushPromises();

        const summaries = wrapper.findAllComponents(MSimilarityPatientSummary);
        const modalities = config.metrics.find((metric) => metric.id === result.metric)!.modalities.map((modality) => modality.id);

        expect(summaries.filter((summary) => summary.props('variant') === 'compact')).toHaveLength(1);
        expect(summaries.filter((summary) => summary.props('variant') === 'criterion').map((summary) => summary.props('modality')))
            .toEqual(result.results.flatMap(() => modalities));
        expect(summaries).toHaveLength(1 + result.results.length * modalities.length);

        const rows = wrapper.findAll('article');

        expect(rows).toHaveLength(result.results.length);
        expect(rows[0].text()).toContain(`${result.results[0].summary.mainDiagnosis!.code} ${result.results[0].summary.mainDiagnosis!.display}`);
        expect(rows[0].text()).toContain('58 J., weiblich, lebend');
        expect(rows[1].text()).toContain('keine Empfehlung');
        expect(wrapper.findComponent(MSimilarityOverview).text()).toContain(`${result.overview.hits} Treffer (Übereinstimmung ab mittel)`);
        expect(wrapper.text()).toContain(view.patient.mainDiagnosis.display);
        expect(client.requests.map((request) => new URL(request.url).pathname)).toEqual([
            '/mtb/similarity/config',
            '/mtb/similarity/patients/MTB-Q1',
            '/mtb/similarity/searches',
        ]);
        expect(rows[0].get('a[target=_blank]').attributes('href')).toBe(`/mtb/patients/${encodeURIComponent(result.results[0].patientId)}`);
        await wrapper.findAll('button').find((button) => button.text().startsWith('Vergleichen'))!.trigger('click');
        await flushPromises();
        expect(client.requests.at(-1)?.url).toContain('/mtb/similarity/explanations');

        const dialog = new DOMWrapper(document.body).get(`[role="dialog"][aria-label="Vergleich ${shortId('MTB-Q1')} mit ${shortId(result.results[0].patientId)}"]`);

        expect(dialog.get('h2').text()).toContain(`${shortId('MTB-Q1')} ↔`);
        expect(dialog.findAll('a').find((link) => link.text().startsWith('Patient öffnen'))!.attributes('href'))
            .toBe(`/mtb/patients/${encodeURIComponent(result.results[0].patientId)}`);

        expect(dialog.text()).toContain('Indexpatient');
        expect(dialog.get('[role=table]').findAll('[role=columnheader]').map((cell) => cell.text()).filter(Boolean)).toEqual(['Bereich', 'Indexpatient', 'Vergleichsfall', 'Beziehung']);
        expect(dialog.findAll('[role=rowheader]').filter((cell) => cell.text() === 'Alter bei Diagnose')).toHaveLength(1);
    });

    it('should keep the search profile in the address and restore it from there', async () => {
        const navigate = vi.mocked(nuxt.navigateTo);
        const route = vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'MTB-Q1' }, query: { from: '/mtb/patients', profil: 'mutation_exact' } } as never);

        navigate.mockClear();

        try {
            const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
                'GET /mtb/similarity/config': () => config,
                'GET /mtb/similarity/patients/MTB-Q1': () => view,
                'POST /mtb/similarity/searches': (request) => ({
                    ...result,
                    request: echo(request.body as { preset : string }),
                }),
            });

            await flushPromises();

            const search = client.requests.find((request) => request.url.endsWith('/similarity/searches'))!;

            expect((search.body as { preset : string }).preset).toBe('MUTATION_EXACT');
            expect(navigate).not.toHaveBeenCalled();
            expect(wrapper.get('main header p').text().replace(/\s+/g, ' ')).toBe(`Indexpatient ${shortId('MTB-Q1')} · Molekulares Tumorboard · Indexpatient öffnenAkte öffnen (${shortId('MTB-Q1')})`);
        } finally {
            route.mockRestore();
        }

        const { wrapper } = mountModuleComponent(SimilarityPage, {}, {
            'GET /mtb/similarity/config': () => config,
            'GET /mtb/similarity/patients/MTB-Q1': () => view,
            'POST /mtb/similarity/searches': () => result,
        });

        await flushPromises();
        expect(navigate).toHaveBeenLastCalledWith({ query: { profil: view.defaultPreset.toLowerCase() } }, { replace: true });
        wrapper.unmount();
    });

    it.each([403, 404])('should show unavailable for config %s without loading a patient', async (status) => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, { 'GET /mtb/similarity/config': () => fakeResponse(status) });

        await flushPromises();

        expect(wrapper.text()).toContain('Die Suche nach ähnlichen Patienten ist an diesem Standort nicht freigeschaltet.');
        expect(client.requests).toHaveLength(1);
    });

    it('should show a retryable workspace after a server error', async () => {
        let attempts = 0;
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
            'GET /mtb/similarity/config': () => (++attempts <= 1 ? fakeResponse(500) : config),
            'GET /mtb/similarity/patients/MTB-Q1': () => view,
            'POST /mtb/similarity/searches': () => result,
        });

        await flushPromises();
        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(true);
        expect(wrapper.text()).toContain('Die Suche nach ähnlichen Patienten ist gerade nicht erreichbar.');
        expect(wrapper.findAll('button').some((button) => button.text() === 'Erneut versuchen')).toBe(true);
        expect(client.requests).toHaveLength(1);
        await wrapper.findAll('button').find((button) => button.text() === 'Erneut versuchen')!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).not.toContain('gerade nicht erreichbar');
        expect(client.requests.filter((request) => request.url.endsWith('/similarity/config'))).toHaveLength(2);
        expect(client.requests).toHaveLength(4);
    });

    it('should preserve the main landmark and announce only the loading text', async () => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, { 'GET /mtb/similarity/config': () => fakeResponse(403) });

        await nextTick();

        const status = wrapper.get('[role="status"]');

        expect(status.text()).not.toContain('Ähnliche Patienten werden gesucht …');
        expect(wrapper.get('main h1').text()).toBe('Ähnliche Patienten');
        expect(status.find('h1').exists()).toBe(false);
        expect(wrapper.findAll('main')).toHaveLength(1);
        await flushPromises();

        expect(wrapper.get('[role="status"]').text()).toContain('an diesem Standort nicht freigeschaltet.');
        expect(wrapper.get('main').attributes('role')).toBeUndefined();
        expect(wrapper.get('main h1').text()).toBe('Ähnliche Patienten');
        expect(status.find('h1').exists()).toBe(false);
        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(true);
        expect(client.requests).toHaveLength(1);
    });
});
