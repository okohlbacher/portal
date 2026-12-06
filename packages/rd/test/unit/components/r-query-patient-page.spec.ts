import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { Suspense, defineComponent, h } from 'vue';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import PatientPage from '../../../src/runtime/pages/query/[id]/patients/[patientId].vue';
import config from '@similarity-fixtures/rd-config.json';
import { mountModuleComponent } from '../../utils';

enableAutoUnmount(afterEach);

describe('RQueryPatientPage', () => {
    it.each([
        {
            site: 'site-a',
            status: 200,
            visible: true,
        },
        {
            site: undefined,
            status: 200,
            visible: true,
        },
        {
            site: 'site-b',
            status: 200,
            visible: false,
        },
        {
            site: 'site-a',
            status: 404,
            visible: false,
        },
        {
            site: 'site-a',
            status: 403,
            visible: false,
        },
    ])('should set entry visibility to $visible for site $site and config $status', async ({
        site,
        status,
        visible,
    }) => {
        const matchProps = {
            queryId: 'q-1',
            index: 0,
            entity: {
                id: 'RD-Q1',
                age: { value: 4, unit: 'Years' },
                gender: { code: 'female', display: 'Weiblich' },
                vitalStatus: { code: 'alive', display: 'Lebend' },
                managingSite: site ? { code: site } : undefined,
            },
        };
        const component = defineComponent({ setup: () => () => h(Suspense, null, { default: () => h(PatientPage, { entity: { id: 'q-1' } }) }) });
        const { wrapper } = mountModuleComponent(component, {}, {
            'GET /rd/queries/:id/patient-record/:patientId': () => ({ patient: matchProps.entity }),
            'GET /rd/similarity/config': () => (status === 200 ? config : fakeResponse(status, {})),
            'GET /rd/sites': () => ({ local: { code: 'site-a' }, others: [] }),
        });

        await flushPromises();
        expect(wrapper.text().includes('Ähnliche Patienten')).toBe(visible);

        const back = wrapper.find('a[href="/rd/query/q-1/patients"]');

        expect(back.text()).toContain('Zu den Patienten');

        if (visible) {
            const link = wrapper.findAll('a[href]').find((node) => node.text() === 'Ähnliche Patienten');

            expect(link?.exists()).toBe(true);
            expect(link!.attributes('href')).toBe(`/rd/similarity/RD-Q1?from=${encodeURIComponent('/rd/query/q-1/patients/RD-Q1')}`);
        }

        wrapper.unmount();
    });
});
