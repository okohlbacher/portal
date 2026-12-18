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
import { RDHTTPClient, provideHTTPClient } from '../../../src/runtime/core';
import * as nuxt from '../../utils/nuxt';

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

async function mountPage(code: string, byCode: string[], query: Record<string, string> = {}) {
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: code }, query } as never);

    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] });

    await router.push(`/rd/similarity/${code}`);

    const replace = vi.spyOn(router, 'replace');
    const mounted = mountComponent(SimilarityPage, {}, {
        'POST /rd/queries': () => session(),
        'GET /rd/queries/directory': () => session(),
        'POST /rd/queries/directory/patient-directory:lookup': ({ body }: { body: { exact?: boolean } }) => {
            const entries = body.exact ? [] : byCode.map(entry);

            return { entries, size: entries.length };
        },
        'GET /rd/similarity/config': () => ({ metrics: [] }),
    }, {
        onApp: (app, client) => {
            app.use(router);
            provideToastManager(undefined, app);
            app.component('NuxtLink', defineComponent({ setup: (_props, { attrs, slots }) => () => h('a', { href: attrs.to }, slots.default?.()) }));
            provideHTTPClient(new RDHTTPClient(client), app);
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
        } = await mountPage(code, [pseudonym], { profil: 'matchmaking', from: '/rd/patients' });

        expect(replace).toHaveBeenCalledWith(`/rd/similarity/${encodeURIComponent(pseudonym)}?profil=matchmaking&from=%2Frd%2Fpatients`);
        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(false);
        expect(client.requests.some((request) => request.url.includes('/similarity/'))).toBe(false);
    });

    it('never hashes an unresolved code into another code: a miss shows the input verbatim', async () => {
        const { wrapper, replace } = await mountPage('3g8rq5', []);

        expect(replace).not.toHaveBeenCalled();
        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(false);
        expect(wrapper.get('h1').text()).toBe('Patient nicht gefunden');
        expect(wrapper.get('main header').text()).not.toContain('Indexpatient 3G8RQ5');
        expect(wrapper.get('a[aria-label="Zu den eigenen Fällen"]').attributes('href')).toBe('/rd/patients');
        expect(wrapper.text()).not.toContain(shortId('3g8rq5'));
        expect(wrapper.get('[role=status]').text().replace(/\s+/g, ' ')).toBe('Kein Patient mit der Kurzkennung 3G8RQ5 gefunden.');
    });

    it('offers a choice when the short code is ambiguous', async () => {
        const { wrapper, replace } = await mountPage('3G8RQ5', ['psn-a', 'psn-b'], { from: '/rd/patients' });

        expect(replace).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Die Kurzkennung 3G8RQ5 ist mehrfach vergeben.');
        expect(wrapper.findAll('li a').map((link) => link.attributes('href'))).toEqual([
            '/rd/similarity/psn-a?from=%2Frd%2Fpatients',
            '/rd/similarity/psn-b?from=%2Frd%2Fpatients',
        ]);
    });

    it('passes a pseudonym through to the workspace without a directory lookup', async () => {
        const { wrapper, client } = await mountPage('RD-Q1', []);

        expect(wrapper.findComponent(DSimilarityWorkspace).exists()).toBe(true);
        expect(client.requests.some((request) => request.url.includes('patient-directory'))).toBe(false);
        expect(wrapper.get('main header p').text()).toContain(`Indexpatient ${shortId('RD-Q1')}`);
    });
});
