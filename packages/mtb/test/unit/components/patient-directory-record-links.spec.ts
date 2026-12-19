import { DSimilarityEntryButton } from '@dnpm-dip/vue';
import * as shared from '@dnpm-dip/vue';
import * as authup from '@authup/client-web-kit';
import { renderToString } from '@vue/server-renderer';
import { 
    Suspense, 
    createSSRApp,
    defineComponent, 
    h, 
    reactive, 
    ref,
} from 'vue';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import { VCNavItems } from '@vuecs/navigation';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { createMemoryHistory, createRouter } from 'vue-router';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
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
import config from '@similarity-fixtures/mtb-config.json';

enableAutoUnmount(afterEach);
vi.mock('@authup/client-web-kit', async (importOriginal) => ({
    ...await importOriginal<typeof authup>(),
    usePermissionCheckState: vi.fn(() => ({ allowed: ref(false), settled: ref(true) })),
}));
afterEach(() => vi.restoreAllMocks());

const record: PatientRecord = {
    patient: {
        id: 'PSN/A', 
        gender: { code: 'female' }, 
        birthDate: '1972-01', 
    },
    episodesOfCare: [],
    guidelineTherapies: [],
    guidelineProcedures: [],
    performanceStatus: [],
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
    ['/mtb/patients?page=2', '/mtb/patients?page=2'],
    [undefined, undefined],
    ['/mtb/patientsX', undefined],
    ['https://outside.test/mtb/patients?page=2', undefined],
    ['//outside.test/mtb/patients', undefined],
    ['/rd/patients', undefined],
    [['/mtb/patients'], undefined],
] as const;

it('omits the copy control during server rendering even with permission and a clipboard', async () => {
    vi.mocked(authup.usePermissionCheckState).mockReturnValue({ allowed: ref(true), settled: ref(true) });
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'patient' }, query: { from: '/mtb/patients' } } as never);
    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText: vi.fn() } as never);

    const { wrapper } = mountModuleComponent(createRecordWrapper(), {}, {
        'GET /mtb/queries/query/patient-record/patient': () => record,
        'GET /mtb/similarity/config': () => config,
        'GET /mtb/sites': () => ({ local: { code: 'own' }, others: [] }),
    });

    await flushPromises();
    expect(wrapper.find('button[aria-label="Link zu diesem Patienten kopieren"]').exists()).toBe(true);

    const app = createSSRApp(Page, { entity: { id: 'query' } });

    Object.assign(app._context.provides, wrapper.vm.$.appContext.provides);
    app.component('VCIcon', () => null);
    app.component('NuxtPage', () => null);
    app.component('NuxtLink', () => null);

    const html = await renderToString(app);

    expect(html).not.toContain('Link zu diesem Patienten kopieren');
});

it.each([
    [true, '/mtb/patients?page=2', true, true],
    [false, '/mtb/patients', true, false],
    [true, undefined, true, false],
    [true, '/mtb/query/q/patients', true, false],
    [true, 'https://outside.test/mtb/patients', true, false],
    [true, '/mtb/patients', false, false],
])('shows the copy control only for permitted directory records with a clipboard (%s, %s, %s)', async (allowed, from, clipboard, visible) => {
    vi.mocked(authup.usePermissionCheckState).mockReturnValue({ allowed: ref(allowed), settled: ref(true) });
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { patientId: 'patient' }, query: { from } } as never);

    const writeText = vi.fn().mockResolvedValue(undefined);
    const show = vi.fn();

    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue(clipboard ? { writeText } as never : undefined as never);
    vi.spyOn(shared, 'useToast').mockReturnValue({ show, showError: vi.fn() });

    const copyRecord = { ...record, patient: { ...record.patient, id: 'PSN /#A' } };
    const { wrapper } = mountModuleComponent(createRecordWrapper(), {}, {
        'GET /mtb/queries/query/patient-record/patient': () => copyRecord,
        'GET /mtb/similarity/config': () => config,
        'GET /mtb/sites': () => ({ local: { code: 'own' }, others: [] }),
    });

    await flushPromises();

    const button = wrapper.find('button[aria-label="Link zu diesem Patienten kopieren"]');

    expect(button.exists()).toBe(visible);

    if (!visible) {
        return;
    }

    expect(button.attributes('title')).toBe('Link zu diesem Patienten kopieren');
    await button.trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/mtb/patients/PSN%20%2F%23A`);
    expect(show).toHaveBeenCalledWith('Link kopiert.');
    writeText.mockRejectedValueOnce(new Error('clipboard denied'));
    await button.trigger('click');
    await flushPromises();
    expect(show).toHaveBeenLastCalledWith('Der Link konnte nicht kopiert werden.', { variant: 'danger' });
});

it.each(cases)('keeps the record return destination from setup for %s', async (from, accepted) => {
    const route = reactive({ params: { patientId: 'patient' }, query: { from } });

    vi.spyOn(nuxt, 'useRoute').mockReturnValue(route as never);

    const Subject = createRecordWrapper();
    const { wrapper } = mountModuleComponent(Subject, {}, {
        'GET /mtb/queries/query/patient-record/patient': () => record,
        'GET /mtb/similarity/config': () => config,
        'GET /mtb/sites': () => ({ local: { code: 'own' }, others: [] }),
    });

    await flushPromises();

    const label = accepted ? 'Zu den eigenen Fällen' : 'Zu den Patienten';
    const link = wrapper.findAll('a').find((node) => node.text() === label)!;

    expect(link.attributes('href')).toBe(accepted ?? '/mtb/query/query/patients');

    const returnTo = `/mtb/query/query/patients/PSN%2FA${  accepted ? `?from=${encodeURIComponent(accepted)}` : ''}`;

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
        .toBe(`/mtb/similarity/PSN%2FA?from=${encodeURIComponent(returnTo)}`);
    route.query = { from: undefined };
    await flushPromises();
    expect(link.text()).toBe(label);
    expect(link.attributes('href')).toBe(accepted ?? '/mtb/query/query/patients');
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

    mountModuleComponent(Subject, {}, { 'GET /mtb/queries/query/patient-record/patient': () => fakeResponse(404) });
    await flushPromises();
    expect(nuxt.navigateTo).toHaveBeenCalledWith(accepted ?? { path: '/mtb/query/query/patients' });
    expect(failure).toBeInstanceOf(Error);
    expect(runWithContext).toHaveBeenCalledOnce();
});
