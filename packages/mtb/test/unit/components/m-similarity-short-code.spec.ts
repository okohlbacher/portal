import { shortId } from '@dnpm-dip/kit';
import { DSimilarityWorkspace } from '@dnpm-dip/vue';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { provideToastManager } from '@vuecs/overlays';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import SimilarityPage from '../../../src/runtime/pages/similarity/[patientId].vue';
import { MTBAPIClient, provideHTTPClient } from '../../../src/runtime/core/http-client';
import * as nuxt from '../../utils/nuxt';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import config from '@similarity-fixtures/mtb-config.json';

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

const pseudonym = 'cde81e4f-0000-4bad-9a11-3f6b1b2a7c01';
const session = () => ({
    id: 'directory',
    mode: { code: 'local' },
    expiresAfter: 600,
    peers: [],
    submittedAt: new Date().toISOString(),
    lastUpdate: new Date().toISOString(),
    querier: 'tester',
});
const entry = (id: string) => ({
    id,
    managingSite: { code: 'own' },
    gender: { code: 'female', display: 'Weiblich' },
    age: { value: 54, unit: 'Years' },
    vitalStatus: { code: 'alive', display: 'Lebend' },
});

async function mountPage(code: string, byCode: string[], query: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: code }, query } as never);

    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] });

    await router.push(`/mtb/similarity/${code}`);

    const replace = vi.spyOn(router, 'replace');
    const mounted = mountComponent(SimilarityPage, {}, {
        'POST /mtb/queries': () => session(),
        'GET /mtb/queries/directory': () => session(),
        'POST /mtb/queries/directory/patient-directory:lookup': ({ body }: { body: { exact?: boolean } }) => {
            const entries = body.exact ? [] : byCode.map(entry);

            return { entries, size: entries.length };
        },
        'GET /mtb/similarity/config': () => ({ metrics: [] }),
        ...extra,
    } as never, {
        onApp: (app, client) => {
            app.use(router);
            provideToastManager(undefined, app);
            app.component('NuxtLink', defineComponent({ setup: (_props, { attrs, slots }) => () => h('a', { href: attrs.to }, slots.default?.()) }));
            provideHTTPClient(new MTBAPIClient(client), app);
        },
    });

    await flushPromises();

    return { ...mounted, replace };
}

describe('similarity page addressed by short code', () => {
    it('resolves a unique short code and replaces the address with the pseudonym, keeping the query', async () => {
        const code = shortId(pseudonym);
        const {
            wrapper, 
            replace, 
            client, 
        } = await mountPage(code, [pseudonym], { profil: 'mutation_exact', from: '/mtb/patients' });

        expect(replace).toHaveBeenCalledWith(`/mtb/similarity/${encodeURIComponent(pseudonym)}?profil=mutation_exact&from=%2Fmtb%2Fpatients`);
        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(false);
        expect(client.requests.some((request) => request.url.includes('/similarity/'))).toBe(false);
    });

    it('never hashes an unresolved code into another code: a miss shows the input verbatim', async () => {
        const { wrapper, replace } = await mountPage('3g8rq5', []);

        expect(replace).not.toHaveBeenCalled();
        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(false);
        expect(wrapper.get('h1').text()).toBe('Patient nicht gefunden');
        expect(wrapper.get('main header').text()).not.toContain('Indexpatient 3G8RQ5');
        expect(wrapper.get('main header p').text()).toContain('kein Indexpatient');
        expect(wrapper.text()).not.toContain('Indexpatient öffnen');
        expect(wrapper.get('a[aria-label="Zu den eigenen Fällen"]').attributes('href')).toBe('/mtb/patients');
        expect(nuxt.useHead).toHaveBeenCalled();

        const head = vi.mocked(nuxt.useHead).mock.calls.at(-1)![0] as { title : { value : string | undefined } };

        expect(head.title.value).toBe('Patient nicht gefunden · MTB');
        expect(wrapper.text()).not.toContain(shortId('3g8rq5'));
        expect(wrapper.get('[role=status]').text().replace(/\s+/g, ' ')).toBe('Kein Patient mit der Kurzkennung 3G8RQ5 gefunden.');
    });

    it('offers a choice when the short code is ambiguous', async () => {
        const { wrapper, replace } = await mountPage('3G8RQ5', ['psn-a', 'psn-b'], { from: '/mtb/patients' });

        expect(replace).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Die Kurzkennung 3G8RQ5 ist mehrfach vergeben.');
        expect(wrapper.findAll('li a').map((link) => link.attributes('href'))).toEqual([
            '/mtb/similarity/psn-a?from=%2Fmtb%2Fpatients',
            '/mtb/similarity/psn-b?from=%2Fmtb%2Fpatients',
        ]);
    });

    it('passes a pseudonym through to the workspace without a directory lookup', async () => {
        const { wrapper, client } = await mountPage('MTB-Q1', []);

        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(true);
        expect(client.requests.some((request) => request.url.includes('patient-directory'))).toBe(false);
        expect(wrapper.get('main header p').text()).toContain(`Indexpatient ${shortId('MTB-Q1')}`);
        expect(wrapper.findAll('a').find((link) => link.text().startsWith('Indexpatient öffnen'))!.attributes('href'))
            .toBe('/mtb/patients/MTB-Q1');
    });

    it('names no index patient and offers no retry when the pseudonym does not exist', async () => {
        const { wrapper } = await mountPage('MTB-Q1', [], {}, {
            'GET /mtb/similarity/config': () => config,
            'GET /mtb/similarity/patients/MTB-Q1': () => fakeResponse(404, { issues: [{ details: 'Patient nicht gefunden: MTB-Q1' }] }),
        });

        expect(wrapper.get('h1').text()).toBe('Patient nicht gefunden');
        expect(wrapper.get('main header').text()).not.toContain('Indexpatient MTB');
        expect(wrapper.text()).not.toContain('HTTP 404');
        expect(wrapper.text()).not.toContain('Erneut versuchen');
        expect(wrapper.find('[role=alert]').exists()).toBe(false);
        expect(wrapper.get('[role=status]').text()).toContain('Kein Patient mit diesem Pseudonym gefunden.');

        const head = vi.mocked(nuxt.useHead).mock.calls.at(-1)![0] as { title : { value : string | undefined } };

        expect(head.title.value).toBe('Patient nicht gefunden · MTB');
    });
});
