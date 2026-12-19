import { shortId } from '@dnpm-dip/kit';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { DOMWrapper, enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import SimilarityPage from '../../../src/runtime/pages/similarity/[patientId].vue';
import config from '@similarity-fixtures/rd-config.json';
import patient from '@similarity-fixtures/rd-index-patient.json';
import explanation from '@similarity-fixtures/rd-explanation-result.json';
import result from '@similarity-fixtures/rd-search-result.json';
import { mountModuleComponent } from '../../utils';
import * as nuxt from '../../utils/nuxt';

enableAutoUnmount(afterEach);

function echo(body : { preset : string }) {
    const preset = config.metrics[0].presets.find((p) => p.id === body.preset)!;

    return {
        ...result.request,
        preset: preset.id,
        parameters: { ...result.request.parameters, ...preset.values },
    };
}

describe('RSimilarityPage', () => {
    it.each([404, 500])('should keep the named page header and back link through configuration status %s', async (status) => {
        const { wrapper } = mountModuleComponent(SimilarityPage, {}, { 'GET /rd/similarity/config': () => fakeResponse(status) });

        expect(wrapper.get('h1').text()).toBe('Ähnliche Patienten');
        expect(wrapper.get('a[aria-label="Zu den eigenen Fällen"]').attributes('href')).toBe('/rd/patients');
        await flushPromises();
        expect(wrapper.get('h1').text()).toBe('Ähnliche Patienten');
        expect(wrapper.get('a[aria-label="Zu den eigenen Fällen"]').attributes('href')).toBe('/rd/patients');
        expect(wrapper.get('main').attributes('aria-labelledby')).toBe(wrapper.get('h1').attributes('id'));
        expect(wrapper.get(status === 404 ? '[role=status]' : '[role=alert]').text()).toContain('Die Suche nach ähnlichen Patienten');
        wrapper.unmount();
    });

    it.each([
        ['/rd/query/q/patients/P', 'Zum Patienten'],
        ['/rd/query/q/patients', 'Zur Trefferliste'],
        [undefined, 'Zu den eigenen Fällen'],
    ])('should render the workspace back link for %s', async (from, label) => {
        const route = vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'RD-Q1' }, query: { from } } as never);

        try {
            const { wrapper } = mountModuleComponent(SimilarityPage, {}, {
                'GET /rd/similarity/config': () => config,
                'GET /rd/similarity/patients/RD-Q1': () => patient,
                'POST /rd/similarity/searches': () => result,
            });

            await flushPromises();

            const link = wrapper.findAll('a[href]').find((node) => node.text().includes(label))!;

            expect(wrapper.findAll('a[aria-label]').map((node) => node.attributes('aria-label'))).toEqual([label, label]);

            expect(link.exists()).toBe(true);
            expect(link.attributes('href')).toBe(from ?? '/rd/patients');
            wrapper.unmount();
        } finally {
            route.mockRestore();
        }
    });

    it.each([
        ['/rd/patients?page=2', '/rd/patients?page=2', 'Zu den eigenen Fällen'],
        ['/rd/patientsX', '/rd/patients', 'Zu den eigenen Fällen'],
        ['https://outside.test/rd/patients?page=2', '/rd/patients', 'Zu den eigenen Fällen'],
        [undefined, '/rd/patients', 'Zu den eigenen Fällen'],
        ['/rd/query/q', '/rd/query/q', 'Zur Suche'],
        ['/rd/query/q/patients', '/rd/query/q/patients', 'Zur Trefferliste'],
        // eslint-disable-next-line no-script-url
        ['javascript:alert(1)', '/rd/patients', 'Zu den eigenen Fällen'],
        ['data:text/html,test', '/rd/patients', 'Zu den eigenen Fällen'],
        ['//outside.test/rd/query/q', '/rd/patients', 'Zu den eigenen Fällen'],
        ['/\\outside.test/rd/query/q', '/rd/patients', 'Zu den eigenen Fällen'],
        ['\\\\outside.test/rd/query/q', '/rd/patients', 'Zu den eigenen Fällen'],
        ['/rd/query/q/patients/P', '/rd/query/q/patients/P', 'Zum Patienten'],
        ['/rd/query/../query/q/patients/P', '/rd/query/q/patients/P', 'Zum Patienten'],
        ['/rd/query/../../logout', '/rd/patients', 'Zu den eigenen Fällen'],
        ['/rd/query/%2e%2e/%2e%2e/logout', '/rd/patients', 'Zu den eigenen Fällen'],
        ['https://outside.test/rd/query/q', '/rd/patients', 'Zu den eigenen Fällen'],
        ['/mtb/query/q', '/rd/patients', 'Zu den eigenen Fällen'],
    ])('should normalise the return path %s and label its destination', async (from, destination, label) => {
        const route = vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'RD-Q1' }, query: { from } } as never);

        try {
            const { wrapper } = mountModuleComponent(SimilarityPage, {}, { 'GET /rd/similarity/config': () => fakeResponse(404) });

            await flushPromises();

            const link = wrapper.findAll('a[href]').find((node) => node.text().includes(label))!;

            expect(wrapper.findAll('a[aria-label]').map((node) => node.attributes('aria-label'))).toEqual([label, label]);

            expect(link.exists()).toBe(true);
            expect(link.attributes('href')).toBe(destination);
            wrapper.unmount();
        } finally {
            route.mockRestore();
        }
    });

    it('should pass a server-selected preset through to the first search', async () => {
        const preset = { ...config.metrics[0].presets[0], id: 'SERVER-PRESET' };
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
            'GET /rd/similarity/config': () => ({
                ...config,
                metrics: [{ ...config.metrics[0], presets: [...config.metrics[0].presets, preset] }],
            }),
            'GET /rd/similarity/patients/:id': () => ({ ...patient, defaultPreset: preset.id }),
            'POST /rd/similarity/searches': () => result,
            'POST /rd/similarity/explanations': () => explanation,
        });

        await flushPromises();
        expect(client.requests.filter((request) => request.method === 'POST')).toHaveLength(1);
        expect(client.requests.find((request) => request.method === 'POST')?.body).toMatchObject({ preset: preset.id });
        wrapper.unmount();
    });

    it('should render workspace patient, row summary and overview slots with the default fixtures', async () => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
            'GET /rd/similarity/config': () => config,
            'GET /rd/similarity/patients/:id': () => patient,
            'POST /rd/similarity/searches': () => result,
            'POST /rd/similarity/explanations': () => explanation,
        });

        await flushPromises();
        expect(wrapper.findAll('[role="group"][aria-label="Patientenzusammenfassung"]')).toHaveLength(1);

        const rows = wrapper.findAll('article');

        expect(rows).toHaveLength(result.results.length);
        expect(rows[0].text()).toContain('Dravet-Syndrom (ORPHA:33069) · Genetische Diagnose gesichert');
        expect(rows[0].text()).toContain('1-5 J., weiblich, lebend');
        expect(rows[1].text()).toContain('6-12 J., männlich, lebend');
        expect(rows[0].text()).toContain('= gleich: SCN1A');
        expect(rows[0].get('a[target=_blank]').attributes('href')).toBe(`/rd/patients/${encodeURIComponent(result.results[0].patientId)}`);
        expect(rows[0].text()).not.toContain('Gene:');
        expect(wrapper.find('[data-testid="rd-similarity-overview"]').text()).toContain('Dravet-Syndrom');
        expect(wrapper.text()).toContain('SCN1A');
        expect(client.requests.filter((request) => request.method === 'POST')).toHaveLength(1);
        expect(client.requests.filter((request) => request.url.endsWith('/similarity/config'))).toHaveLength(1);
        expect(client.requests.find((request) => request.method === 'POST')?.body).toMatchObject({ preset: patient.defaultPreset });
        await wrapper.findAll('button').filter((button) => button.text().startsWith('Vergleichen'))[result.results.findIndex((row) => row.patientId === explanation.row.patientId)].trigger('click');
        await flushPromises();
        expect(client.requests.at(-1)?.url).toContain('/rd/similarity/explanations');

        const dialog = new DOMWrapper(document.body).get(`[role="dialog"][aria-label="Vergleich ${shortId(String(nuxt.useRoute().params.patientId))} mit ${shortId(explanation.row.patientId)}"]`);

        expect(dialog.find('[aria-busy]').exists()).toBe(false);
        wrapper.unmount();
    });

    it('should keep the search profile in the address and say what Matchmaking restricts to', async () => {
        const navigate = vi.mocked(nuxt.navigateTo);
        const route = vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'RD-Q1' }, query: { profil: 'matchmaking' } } as never);

        navigate.mockClear();

        try {
            const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
                'GET /rd/similarity/config': () => config,
                'GET /rd/similarity/patients/:id': () => ({ ...patient, defaultPreset: 'DIAGNOSE_ME' }),
                'POST /rd/similarity/searches': (request) => ({
                    ...result,
                    request: echo(request.body as { preset : string }),
                }),
            });

            await flushPromises();
            expect(client.requests.find((request) => request.method === 'POST')?.body).toMatchObject({ preset: 'MATCHMAKING' });
            expect(navigate).not.toHaveBeenCalled();
            expect(wrapper.get('[data-testid=similarity-restriction]').text().replace(/\s+/g, ' '))
                .toBe('Nur: Fälle mit offener Diagnose; Fälle mit gemeinsamem Gen');
            expect(wrapper.get('main header p').text().replace(/\s+/g, ' ')).toBe(`Indexpatient ${shortId('RD-Q1')} · Seltene Erkrankungen · Indexpatient öffnenAkte öffnen (${shortId('RD-Q1')})`);
            wrapper.unmount();
        } finally {
            route.mockRestore();
        }
    });

    it('should recover the workspace through the retry button after a failed probe', async () => {
        let attempts = 0;
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, {
            'GET /rd/similarity/config': () => (++attempts <= 1 ? fakeResponse(500) : config),
            'GET /rd/similarity/patients/RD-Q1': () => patient,
            'POST /rd/similarity/searches': () => result,
        });

        await flushPromises();
        expect(wrapper.text()).toContain('gerade nicht erreichbar');
        expect(client.requests).toHaveLength(1);
        await wrapper.findAll('button').find((button) => button.text() === 'Erneut versuchen')!.trigger('click');
        await flushPromises();
        expect(wrapper.text()).not.toContain('gerade nicht erreichbar');
        expect(client.requests.filter((request) => request.url.endsWith('/similarity/config'))).toHaveLength(2);
        expect(client.requests).toHaveLength(4);
        wrapper.unmount();
    });

    it.each([
        {
            status: 500,
            message: 'Die Suche nach ähnlichen Patienten ist gerade nicht erreichbar.',
            requests: 1,
        },
        {
            status: 403,
            message: 'Die Suche nach ähnlichen Patienten ist an diesem Standort nicht freigeschaltet.',
            requests: 1,
        },
    ])('should report config $status through the appropriate page or workspace state', async ({
        status,
        message,
        requests,
    }) => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, { 'GET /rd/similarity/config': () => fakeResponse(status, {}) });

        await flushPromises();
        expect(wrapper.text()).toContain(message);

        expect(client.requests).toHaveLength(requests);
        wrapper.unmount();
    });

    it('should show unavailability on config 404 without loading the workspace', async () => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, { 'GET /rd/similarity/config': () => fakeResponse(404, {}) });

        await flushPromises();
        expect(wrapper.text()).toContain('Die Suche nach ähnlichen Patienten ist an diesem Standort nicht freigeschaltet.');
        expect(client.requests).toHaveLength(1);
        wrapper.unmount();
    });

    it('should preserve the main landmark and announce only loading text', async () => {
        const { wrapper, client } = mountModuleComponent(SimilarityPage, {}, { 'GET /rd/similarity/config': () => fakeResponse(403) });

        await nextTick();

        const status = wrapper.get('[role="status"]');

        expect(status.text()).not.toContain('Ähnliche Patienten werden gesucht …');
        expect(wrapper.get('main h1').text()).toBe('Ähnliche Patienten');
        expect(status.find('h1').exists()).toBe(false);
        expect(wrapper.findAll('main')).toHaveLength(1);
        await flushPromises();
        expect(wrapper.get('main').attributes('role')).toBeUndefined();
        expect(wrapper.get('[role="status"]').text()).toContain('an diesem Standort nicht freigeschaltet.');
        expect(wrapper.get('main h1').text()).toBe('Ähnliche Patienten');
        expect(status.find('h1').exists()).toBe(false);
        expect(client.requests).toHaveLength(1);
        wrapper.unmount();
    });
});
