import { DSimilarityEntryButton } from '@dnpm-dip/vue';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import { VCNavItems } from '@vuecs/navigation';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { createMemoryHistory, createRouter } from 'vue-router';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { 
    Suspense, 
    defineComponent, 
    h, 
    reactive, 
} from 'vue';
import { 
    afterEach, 
    expect, 
    it, 
    vi, 
} from 'vitest';
import Page from '../../../src/runtime/pages/query/[id]/patients/[patientId].vue';
import type { PatientRecord } from '../../../src/runtime/domains';
import { mountModuleComponent } from '../../utils';
import * as nuxt from '../../utils/nuxt';
import config from '@similarity-fixtures/rd-config.json';

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

const record: PatientRecord = {
    patient: {
        id: 'PSN/A', 
        gender: { code: 'female' }, 
        birthDate: '1972-01', 
    },
    episodesOfCare: [],
    diagnoses: [],
    gmfcsStatus: [],
    hospitalization: { numberOfStays: { code: '0' }, numberOfDays: { code: '0' } },
    hpoTerms: [],
    ngsReports: [],
};

function createRecordWrapper(onError?: (error: unknown) => void) {
    return defineComponent({
        setup() {
            if (onError) {
                const setup = Page.setup as (props: unknown, ctx: unknown) => Promise<unknown>;

                void setup({ entity: { id: 'query' } }, {}).catch(onError);

                return () => null;
            }

            return () => h(Suspense, null, { default: () => h(Page, { entity: { id: 'query' } as never }) });
        },
    });
}

const cases = [
    ['/rd/patients?page=2', '/rd/patients?page=2'],
    [undefined, undefined],
    ['/rd/patientsX', undefined],
    ['https://outside.test/rd/patients?page=2', undefined],
    ['//outside.test/rd/patients', undefined],
    ['/mtb/patients', undefined],
    [['/rd/patients'], undefined],
] as const;

it.each(cases)('keeps the record return destination from setup for %s', async (from, accepted) => {
    const route = reactive({ params: { patientId: 'patient' }, query: { from } });

    vi.spyOn(nuxt, 'useRoute').mockReturnValue(route as never);

    const Subject = createRecordWrapper();
    const { wrapper } = mountModuleComponent(Subject, {}, {
        'GET /rd/queries/query/patient-record/patient': () => record,
        'GET /rd/similarity/config': () => config,
        'GET /rd/sites': () => ({ local: { code: 'own' }, others: [] }),
    });

    await flushPromises();

    const label = accepted ? 'Zu den eigenen Fällen' : 'Zu den Patienten';
    const link = wrapper.findAll('a').find((node) => node.text() === label)!;

    expect(link.attributes('href')).toBe(accepted ?? '/rd/query/query/patients');

    const returnTo = `/rd/query/query/patients/PSN%2FA${  accepted ? `?from=${encodeURIComponent(accepted)}` : ''}`;

    expect(wrapper.getComponent(DSimilarityEntryButton).props('returnTo')).toBe(returnTo);

    const tabs = wrapper.getComponent(VCNavItems).props('data')!;

    expect(tabs.length).toBeGreaterThan(1);

    for (const tab of tabs) {
        expect(tab.url).toBe(`${tab.activeMatch}${accepted ? `?from=${encodeURIComponent(accepted)}` : ''}`);
        expect(tab.activeMatch).not.toContain('?');

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
        });

        await router.push(tab.activeMatch!);

        const { wrapper: navigation } = mountComponent(VCNavItems, { data: tabs }, {}, {
            onApp: (app) => {
                app.use(router); 
            }, 
        });

        await flushPromises();

        const active = navigation.findAll('a[data-active]');

        expect(active).toHaveLength(1);
        expect(active[0]!.attributes('href')).toBe(tab.url);
    }

    expect(wrapper.findAll('a').find((node) => node.text() === 'Ähnliche Patienten')!.attributes('href'))
        .toBe(`/rd/similarity/PSN%2FA?from=${encodeURIComponent(returnTo)}`);
    route.query = { from: undefined };
    await flushPromises();
    expect(link.text()).toBe(label);
    expect(link.attributes('href')).toBe(accepted ?? '/rd/query/query/patients');
    expect(wrapper.getComponent(DSimilarityEntryButton).props('returnTo')).toBe(returnTo);
});

it.each(cases)('uses the accepted directory destination on record load failure for %s', async (from, accepted) => {
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'patient' }, query: { from } } as never);
    nuxt.navigateTo.mockClear();

    const runWithContext = vi.fn((fn: () => unknown) => fn());

    vi.spyOn(nuxt, 'useNuxtApp').mockReturnValue({ runWithContext } as never);

    let failure: unknown;
    const Subject = createRecordWrapper((error) => {
        failure = error;
    });

    mountModuleComponent(Subject, {}, { 'GET /rd/queries/query/patient-record/patient': () => fakeResponse(404) });
    await flushPromises();
    expect(nuxt.navigateTo).toHaveBeenCalledWith(accepted ?? { path: '/rd/query/query' });
    expect(failure).toBeInstanceOf(Error);
    expect(runWithContext).toHaveBeenCalledOnce();
});
