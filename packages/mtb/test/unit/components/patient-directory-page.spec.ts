import * as authup from '@authup/client-web-kit';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { DPatientDirectory, PageMetaKey, usePatientDirectoryStore } from '@dnpm-dip/vue';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { ref } from 'vue';
import { 
    afterEach, 
    expect, 
    it, 
    vi, 
} from 'vitest';
import Page from '../../../src/runtime/pages/patients/index.vue';
import { MTBAPIClient, provideHTTPClient } from '../../../src/runtime/core/http-client';
import { definePageMeta } from '../../utils/nuxt';
import config from '@similarity-fixtures/mtb-config.json';

vi.mock('@authup/client-web-kit', async (importOriginal) => ({
    ...await importOriginal<typeof authup>(),
    usePermissionCheckState: vi.fn(),
}));

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

async function setup(directory: boolean, record: boolean, settled = ref(true)) {
    const permission = vi.mocked(authup.usePermissionCheckState)
        .mockImplementation((ctx) => ({ allowed: ref(ctx.name === 'mtb_patient_directory_read' ? directory : record), settled }));
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
    });

    await router.push('/mtb/patients?page=2&sort=-age.value');

    const mounted = mountComponent(Page, {}, {
        'POST /mtb/queries': () => ({
            id: 'directory',
            mode: { code: 'local' },
            submittedAt: new Date().toISOString(),
            expiresAfter: 600,
            lastUpdate: new Date().toISOString(),
            peers: [],
            querier: 'tester',
        }),
        'GET /mtb/queries/directory/patient-matches': () => ({
            size: 100,
            entries: [{
                id: 'PSN/A',
                age: { value: 54, unit: 'Years' },
                gender: { code: 'female', display: 'Weiblich' },
                vitalStatus: { code: 'alive', display: 'Lebend' },
                managingSite: { code: 'own' },
            }],
        }),
        'GET /mtb/similarity/config': () => config,
        'GET /mtb/sites': () => ({ local: { code: 'own' }, others: [] }),
    }, {
        onApp: (app, client) => {
            app.use(router);
            app.component('NuxtLink', (props: { to: string }, { slots }: { slots: Record<string, () => unknown> }) => slots.default?.());
            provideHTTPClient(new MTBAPIClient(client), app);
        },
    });

    await flushPromises();

    return { ...mounted, permission };
}

it.each([[false, true], [true, false], [false, false]])('denies access without both permissions (%s, %s) without requests', async (directory, record) => {
    const {
        wrapper, 
        client, 
        permission, 
    } = await setup(directory, record);

    expect(wrapper.get('h1').text()).toBe('Eigene Fälle');
    expect(wrapper.text()).toContain('Molekulares Tumorboard · eigener Standort');
    expect(wrapper.text()).toContain('Keine Berechtigung für „Eigene Fälle“');
    expect(client.requests).toHaveLength(0);
    expect(permission.mock.calls.map(([ctx]) => ctx.name)).toEqual([
        'mtb_patient_directory_read', 
        'mtb_patient_record_read',
    ]);
    expect(definePageMeta).toHaveBeenLastCalledWith({
        [PageMetaKey.NAVIGATION_TOP_ID]: 'mtb',
        [PageMetaKey.NAVIGATION_SIDE_ID]: 'mtb-patients',
        [PageMetaKey.REQUIRED_LOGGED_IN]: true,
    });
});

it('waits for permission settlement without showing denial or loading data', async () => {
    const settled = ref(false);
    const {
        wrapper, 
        client, 
        pinia, 
    } = await setup(true, true, settled);

    expect(wrapper.findComponent(DPatientDirectory).exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Keine Berechtigung');
    expect(client.requests).toHaveLength(0);
    settled.value = true;
    await flushPromises();
    expect(wrapper.findComponent(DPatientDirectory).exists()).toBe(true);
    expect(client.requests.some((request) => request.method === 'POST')).toBe(true);
    usePatientDirectoryStore(pinia).reset();
});

it('loads the shared directory and supplies similarity actions with its return destination', async () => {
    const {
        wrapper, 
        client, 
        pinia, 
    } = await setup(true, true);

    expect(wrapper.findComponent(DPatientDirectory).exists()).toBe(true);
    expect(client.requests.some((request) => request.method === 'POST' && request.url.endsWith('/mtb/queries'))).toBe(true);

    const { DSimilarityEntryButton } = await import('@dnpm-dip/vue');
    const button = wrapper.getComponent(DSimilarityEntryButton);

    expect(button.props()).toMatchObject({
        useCase: 'MTB',
        to: '/mtb/similarity/PSN%2FA',
        returnTo: '/mtb/patients?page=2&sort=-age.value',
        size: 'sm',
        managingSite: { code: 'own' },
    });
    usePatientDirectoryStore(pinia).reset();
});
