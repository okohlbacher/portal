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
import { shortId } from '@dnpm-dip/kit';
import { mountModuleComponent } from '../../utils';
import config from '@similarity-fixtures/mtb-config.json';

enableAutoUnmount(afterEach);

const patient = {
    id: 'MTB-Q1',
    gender: { code: 'female', display: 'Weiblich' },
    age: { value: 62, unit: 'years' },
    vitalStatus: { code: 'alive', display: 'Lebend' },
};

function mountEntry(managingSite?: { code: string, display: string } | null, status = 200) {
    const entity = { ...patient, managingSite };
    const component = defineComponent({ setup: () => () => h(Suspense, null, { default: () => h(PatientPage, { entity: { id: 'query-1' } as never }) }) });

    return mountModuleComponent(component, {}, {
        'GET /mtb/similarity/config': () => (status === 200 ? config : fakeResponse(status)),
        'GET /mtb/sites': () => ({ local: { code: 'own', display: 'Eigener Standort' }, others: [] }),
        'GET /mtb/queries/query-1/patient-record/MTB-Q1': () => ({ patient: entity }),
    });
}

describe('MQueryPatientPage', () => {
    it.each([
        ['own site', { code: 'own', display: 'Eigener Standort' }, true],
        ['no site', undefined, true],
        ['null site', null, true],
        ['other site', { code: 'other', display: 'Anderer Standort' }, false],
    ] as const)('should set entry visibility for %s to %s', async (_label, site, visible) => {
        const { wrapper, client } = mountEntry(site);

        await flushPromises();

        const link = wrapper.findAll('a[href]').find((node) => node.text() === 'Ähnliche Patienten');

        expect(!!link).toBe(visible);

        if (visible) {
            expect(link!.attributes('href')).toBe(`/mtb/similarity/MTB-Q1?from=${encodeURIComponent('/mtb/query/query-1/patients/MTB-Q1')}`);
        }

        expect(client.requests.some((request) => request.url.includes('/mtb/similarity/config'))).toBe(true);
    });

    it.each([403, 404])('should hide the entry for config %s', async (status) => {
        const { wrapper } = mountEntry(undefined, status);

        await flushPromises();

        expect(wrapper.text()).not.toContain('Ähnliche Patienten');
    });

    it('names the patient by short code in a main landmark and discloses the pseudonym on request', async () => {
        const { wrapper } = mountEntry(undefined);

        await flushPromises();

        const main = wrapper.get('main');
        const heading = main.get('h1');

        expect(heading.text()).toBe(`Patient ${shortId('MTB-Q1')}`);
        expect(heading.get('span').attributes('title')).toBe('Pseudonym MTB-Q1');
        expect(wrapper.find('header').exists()).toBe(false);

        const toggle = main.findAll('button').find((button) => button.text() === 'Pseudonym anzeigen')!;
        const region = main.get(`#${toggle.attributes('aria-controls')}`);

        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect((region.element as HTMLElement).style.display).toBe('none');
        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect((region.element as HTMLElement).style.display).toBe('');
        expect(region.get('code').text()).toBe('MTB-Q1');
        expect(main.text()).toContain('kein NGS-Bericht · ; kein Beschluss');
    });
});
