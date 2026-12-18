import type { FakeHandlerMap } from '@dnpm-dip/http-kit/testing';
import type { PatientDirectoryEntry, QueryBase, QueryPatientDirectory } from '@dnpm-dip/http-kit';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import { renderToString } from '@vue/server-renderer';
import { flushPromises } from '@vue/test-utils';
import { createSSRApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    DPatientLink,
    getPatientDirectoryFrom,
    usePatientDirectoryStore,
    useQuerySessionStore,
} from '../../../../src';
import { mountComponent } from '../../../../src/testing';

const cleanups: (() => void)[] = [];
const session: QueryBase = {
    id: 'directory',
    mode: { code: 'local' },
    expiresAfter: 600,
    peers: [],
    submittedAt: new Date().toISOString(),
    lastUpdate: new Date().toISOString(),
    querier: 'tester',
};
const patient = (id: string): PatientDirectoryEntry => ({
    id,
    managingSite: { code: 'own' },
    gender: { code: 'female', display: 'Weiblich' },
    age: { value: 54, unit: 'Years' },
    vitalStatus: { code: 'alive', display: 'Lebend' },
});

async function setup(uc: string, value = 'PSN /#A', handlers: FakeHandlerMap = {}, allowed = true) {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
    });

    await router.push(`/${uc}/patients/${encodeURIComponent(value)}`);

    const replace = vi.spyOn(router, 'replace');
    const mounted = mountComponent(DPatientLink, {
        useCase: uc,
        patientId: value,
        hasPermission: allowed,
    }, {
        [`POST /${uc}/queries`]: () => session,
        [`GET /${uc}/queries/directory`]: () => session,
        [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => ({ entries: [patient(value.trim())], size: 1 }),
        ...handlers,
    }, {
        onApp: (app) => {
            app.use(router);
        },
    });

    cleanups.push(() => {
        usePatientDirectoryStore(mounted.pinia).reset();
        mounted.wrapper.unmount();
    });

    return {
        ...mounted,
        router,
        replace,
    };
}

afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.restoreAllMocks();
});

describe.each(['mtb', 'rd'])('patient link for %s', (uc) => {
    it('sends one exact lookup after mount and replaces the route with an encoded record and directory return', async () => {
        const {
            wrapper,
            client,
            replace,
        } = await setup(uc, ' \nPSN /#A ');

        expect(wrapper.text()).toContain('Patient wird gesucht …');
        expect(wrapper.get('[aria-busy]').attributes('aria-busy')).toBe('true');
        await flushPromises();
        expect(client.requests).toHaveLength(2);
        expect(client.requests[1]!.body).toEqual({ id: 'PSN /#A', exact: true });
        expect(replace).toHaveBeenCalledExactlyOnceWith(`/${uc}/query/directory/patients/PSN%20%2F%23A?from=${encodeURIComponent(`/${uc}/patients`)}`);
        expect(wrapper.text()).not.toContain('PSN');
    });

    it('renders loading on the server without a session or request', async () => {
        const {
            wrapper,
            client,
            pinia,
        } = await setup(uc, 'secret', {}, false);
        const app = createSSRApp(DPatientLink, {
            useCase: uc,
            patientId: 'secret',
            hasPermission: true,
        });

        Object.assign(app._context.provides, wrapper.vm.$.appContext.provides);
        app.component('VCIcon', () => null);

        const html = await renderToString(app);

        expect(html).toContain('Patient wird gesucht …');
        expect(html).toContain('aria-busy="true"');
        expect(html).not.toContain('secret');
        expect(client.requests).toHaveLength(0);
        expect(usePatientDirectoryStore(pinia).sessions).toEqual({});
    });

    it.each(['', ' \n ', 'x'.repeat(257)])('rejects invalid parameters without a request (%s)', async (value) => {
        const {
            wrapper,
            client,
            replace,
        } = await setup(uc, value);

        await flushPromises();
        expect(wrapper.text()).toContain('Kein Patient mit diesem Pseudonym oder dieser Kurzkennung im Suchmodul dieses Standorts.');
        expect(wrapper.get('a').attributes('href')).toBe(`/${uc}/patients`);
        expect(client.requests).toHaveLength(0);
        expect(replace).not.toHaveBeenCalled();
    });

    it.each(['unknown', 'case variant', 'prefix', 'empty module'])('shows a neutral miss for %s without opening a record', async (cause) => {
        const entries: PatientDirectoryEntry[] = [];

        if (cause === 'case variant') {
            entries.push(patient('UNKNOWN'));
        } else if (cause === 'prefix') {
            entries.push(patient('unknown-suffix'));
        }

        const {
            wrapper,
            client,
            replace,
        } = await setup(uc, 'unknown', {
            ...(cause === 'empty module' ? { [`POST /${uc}/queries`]: () => fakeResponse(404) } : {}),
            [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => ({ entries, size: entries.length }),
        });

        await flushPromises();
        expect(wrapper.text()).toContain('Kein Patient mit diesem Pseudonym oder dieser Kurzkennung im Suchmodul dieses Standorts.');
        expect(replace).not.toHaveBeenCalled();
        expect(client.requests.some((request) => request.url.includes('patient-record'))).toBe(false);
        expect(wrapper.text()).not.toContain('unknown');
    });

    it('falls back to a short-code lookup when no pseudonym matches exactly', async () => {
        const { client, replace } = await setup(uc, '3g8rq5', {
            [`POST /${uc}/queries/directory/patient-directory:lookup`]: ({ body }: { body: { exact?: boolean } }) => (body.exact ?
                { entries: [], size: 0 } :
                { entries: [patient('10554fcf-full')], size: 1 }),
        });

        await flushPromises();
        expect(client.requests.filter((request) => request.url.includes(':lookup')).map((request) => request.body)).toEqual([{ id: '3g8rq5', exact: true }, { id: '3g8rq5' }]);
        expect(replace).toHaveBeenCalledExactlyOnceWith(`/${uc}/query/directory/patients/10554fcf-full?from=${encodeURIComponent(`/${uc}/patients`)}`);
    });

    it('lets the user choose when a short code is shared', async () => {
        const { wrapper, replace } = await setup(uc, 'ABCDEF', {
            [`POST /${uc}/queries/directory/patient-directory:lookup`]: ({ body }: { body: { exact?: boolean } }) => (body.exact ?
                { entries: [], size: 0 } :
                { entries: [patient('first-psn'), patient('second-psn')], size: 2 }),
        });

        await flushPromises();
        expect(replace).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Die Kurzkennung ist mehrfach vergeben.');
        expect(wrapper.findAll('li a').map((link) => link.attributes('href'))).toEqual([
            `/${uc}/query/directory/patients/first-psn?from=${encodeURIComponent(`/${uc}/patients`)}`,
            `/${uc}/query/directory/patients/second-psn?from=${encodeURIComponent(`/${uc}/patients`)}`,
        ]);
    });

    it('does not try a short-code lookup for values that cannot be codes', async () => {
        const { client } = await setup(uc, 'ABCDEU', { [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => ({ entries: [], size: 0 }) });

        await flushPromises();
        expect(client.requests.filter((request) => request.url.includes(':lookup'))).toHaveLength(1);
    });

    it.each(['miss', 'error', 'denied'])('stops tracking its directory session after leaving a %s', async (state) => {
        const { wrapper, pinia } = await setup(uc, 'unknown', {
            [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => {
                if (state === 'miss') {
                    return { entries: [], size: 0 };
                }

                return fakeResponse(state === 'denied' ? 403 : 500);
            },
        });
        const tracker = useQuerySessionStore(pinia, wrapper.vm.$.appContext.app);

        await flushPromises();
        expect(tracker.session?.id).toBe('directory');
        wrapper.unmount();
        expect(tracker.session).toBeNull();
    });

    it('denies access without requests', async () => {
        const { wrapper, client } = await setup(uc, 'secret', {}, false);

        await flushPromises();
        expect(wrapper.text()).toContain('Keine Berechtigung für „Eigene Fälle“');
        expect(wrapper.text()).toContain(`${uc.toUpperCase()}: Eigene Fälle`);
        expect(wrapper.find('a').exists()).toBe(false);
        expect(client.requests).toHaveLength(0);
    });

    it.each([403, 500])('handles backend status %s without exposing the parameter', async (status) => {
        const { wrapper, replace } = await setup(uc, 'secret', { [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => fakeResponse(status) });

        await flushPromises();
        expect(wrapper.text()).toContain(status === 403 ? 'Keine Berechtigung' : 'Der Patient konnte nicht geöffnet werden.');
        expect(wrapper.text()).not.toContain('secret');
        expect(replace).not.toHaveBeenCalled();
    });

    it('retries a network failure on request', async () => {
        let failed = true;
        const {
            wrapper,
            client,
            replace,
        } = await setup(uc, 'secret', {
            [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => {
                if (failed) {
                    throw new Error('network');
                }

                return { entries: [patient('secret')], size: 1 };
            },
            [`GET /${uc}/queries/directory`]: () => session,
        });

        await flushPromises();
        expect(wrapper.text()).toContain('Der Patient konnte nicht geöffnet werden.');
        failed = false;
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(client.requests.filter((request) => request.url.includes(':lookup'))).toHaveLength(2);
        expect(replace).toHaveBeenCalledOnce();
    });

    it('does not navigate after leaving while a lookup is pending', async () => {
        const pending = Promise.withResolvers<QueryPatientDirectory>();
        const { wrapper, replace } = await setup(uc, 'secret', { [`POST /${uc}/queries/directory/patient-directory:lookup`]: () => pending.promise });

        await flushPromises();
        wrapper.unmount();
        pending.resolve({ entries: [patient('secret')], size: 1 });
        await flushPromises();
        expect(replace).not.toHaveBeenCalled();
    });
});

it.each([
    ['/mtb/patients?page=2&sort=-age#top', '/mtb/patients?page=2&sort=-age#top'],
    ['https://portal.test/mtb/patients', '/mtb/patients'],
    ['https://outside.test/mtb/patients', undefined],
    ['//outside.test/mtb/patients', undefined],
    ['/mtb/patients/secret', undefined],
    ['/mtb/patientsX', undefined],
    ['/rd/patients', undefined],
    ['/mtb/query/q/patients', undefined],
    ['/mtb/patients/../query', undefined],
    [['/mtb/patients'], undefined],
    [undefined, undefined],
])('accepts only a same-origin directory return from %s', (value, expected) => {
    expect(getPatientDirectoryFrom(value, 'mtb', 'https://portal.test')).toBe(expected);
});
