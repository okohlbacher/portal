import * as authup from '@authup/client-web-kit';
import { DPatientLink, PageMetaKey, usePatientDirectoryStore } from '@dnpm-dip/vue';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
    afterEach,
    expect,
    it,
    vi,
} from 'vitest';
import Page from '../../../src/runtime/pages/patients/[patientId].vue';
import * as nuxt from '../../utils/nuxt';

vi.mock('@authup/client-web-kit', async (importOriginal) => ({
    ...await importOriginal<typeof authup>(),
    usePermissionCheckState: vi.fn(),
}));

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

it.each([[false, true], [true, false], [false, false], [true, true]])('checks directory and record permissions in setup (%s, %s)', async (directory, record) => {
    const settled = ref(false);

    vi.mocked(authup.usePermissionCheckState).mockImplementation((ctx) => ({ allowed: ref(ctx.name === 'mtb_patient_directory_read' ? directory : record), settled }));
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'PSN /#A' }, query: {} } as never);

    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] });

    await router.push('/mtb/patients/PSN%20%2F%23A');

    const {
        wrapper,
        client,
        pinia,
    } = mountComponent(Page, {}, {
        'POST /mtb/queries': () => ({
            id: 'directory',
            mode: { code: 'local' },
            expiresAfter: 600,
            peers: [],
            submittedAt: new Date().toISOString(),
            lastUpdate: new Date().toISOString(),
            querier: 'tester',
        }),
        'POST /mtb/queries/directory/patient-directory:lookup': () => ({
            entries: [{
                id: 'PSN /#A',
                managingSite: { code: 'own' },
                gender: { code: 'female', display: 'Weiblich' },
                age: { value: 54, unit: 'Years' },
                vitalStatus: { code: 'alive', display: 'Lebend' },
            }],
            size: 1,
        }),
    }, {
        onApp: (app) => {
            app.use(router);
        },
    });

    expect(wrapper.get('h1').text()).toBe('Eigene Fälle');
    expect(wrapper.text()).toContain('Molekulares Tumorboard · eigener Standort');
    expect(wrapper.text()).toContain('Patient wird gesucht …');
    expect(client.requests).toHaveLength(0);
    settled.value = true;
    await flushPromises();
    expect(wrapper.getComponent(DPatientLink).props()).toMatchObject({
        useCase: 'mtb',
        patientId: 'PSN /#A',
        hasPermission: directory && record,
    });
    expect(client.requests).toHaveLength(directory && record ? 2 : 0);
    expect(wrapper.text().includes('Keine Berechtigung')).toBe(!(directory && record));
    expect(authup.usePermissionCheckState).toHaveBeenCalledWith({ name: 'mtb_patient_directory_read' });
    expect(authup.usePermissionCheckState).toHaveBeenCalledWith({ name: 'mtb_patient_record_read' });
    expect(nuxt.definePageMeta).toHaveBeenLastCalledWith({
        [PageMetaKey.NAVIGATION_TOP_ID]: 'mtb',
        [PageMetaKey.NAVIGATION_SIDE_ID]: 'mtb-patients',
        [PageMetaKey.REQUIRED_LOGGED_IN]: true,
    });
    usePatientDirectoryStore(pinia).reset();
});
