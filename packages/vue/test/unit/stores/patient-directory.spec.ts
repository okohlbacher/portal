import type { QueryBase } from '@dnpm-dip/http-kit';
import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import type { FakeHandlerMap } from '@dnpm-dip/http-kit/testing';
import { defineComponent, h } from 'vue';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { usePatientDirectoryStore, useQuerySessionStore } from '../../../src';
import { mountComponent } from '../../../src/testing';

const session = (id = 'query-1'): QueryBase => ({
    id,
    submittedAt: '2026-12-07T14:32:05.118',
    querier: 'tester',
    mode: { code: 'local' },
    expiresAfter: 600,
    lastUpdate: new Date().toISOString(),
    peers: [],
});

let store: ReturnType<typeof usePatientDirectoryStore>;
let tracker: ReturnType<typeof useQuerySessionStore>;
const Probe = defineComponent({
    setup() {
        store = usePatientDirectoryStore();
        tracker = useQuerySessionStore();

        return () => h('div');
    },
});
const cleanups: (() => void)[] = [];

function setup(handlers: FakeHandlerMap = {}) {
    let count = 0;
    const mounted = mountComponent(Probe, {}, {
        'POST /mtb/queries': () => session(`query-${++count}`),
        'GET /mtb/queries/:id': (req) => session(req.params.id),
        ...handlers,
    });

    cleanups.push(() => {
        store.reset(); mounted.wrapper.unmount();
    });

    return mounted.client;
}

afterEach(() => {
    vi.unstubAllGlobals();
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.useRealTimers();
});

describe('patient directory sessions', () => {
    it('does not start keep-alive when acquiring a session on the server', async () => {
        setup();

        const track = vi.spyOn(tracker, 'track');

        vi.stubGlobal('window', undefined);
        await store.ensureSession('mtb');
        expect(track).not.toHaveBeenCalled();
        expect(tracker.session).toBeNull();
    });

    it('creates and reuses a local session and tracks it for keep-alive', async () => {
        const client = setup();

        expect((await store.ensureSession('mtb'))?.id).toBe('query-1');
        expect((await store.ensureSession('mtb'))?.id).toBe('query-1');
        expect(client.requests.map((req) => req.method)).toEqual(['POST', 'GET']);
        expect(client.requests[0]?.body).toEqual({ mode: { code: 'local' } });
        expect(store.sessions.mtb?.queryId).toBe('query-1');
        expect(tracker.session?.id).toBe('query-1');
        expect(Object.keys(store.sessions.mtb!)).toEqual(['queryId', 'submittedAt']);
    });

    it('shares an in-flight create between concurrent callers', async () => {
        const client = setup();
        const results = await Promise.all([store.ensureSession('mtb'), store.ensureSession('mtb')]);

        expect(results[0]?.id).toBe(results[1]?.id);
        expect(client.requests).toHaveLength(1);
    });

    it.each([
        { mode: { code: 'federated' } },
        { criteria: {} },
        { criteria: { diagnosis: 'x' } },
    ])('replaces a session that changed to %j', async (changed) => {
        const client = setup({ 'GET /mtb/queries/:id': () => ({ ...session(), ...changed }) });

        await store.ensureSession('mtb');
        expect((await store.ensureSession('mtb'))?.id).toBe('query-2');
        expect(client.requests.map((req) => req.method)).toEqual(['POST', 'GET', 'POST']);
    });

    it.each([403, 404])('renews on reuse status %s', async (status) => {
        setup({ 'GET /mtb/queries/:id': () => fakeResponse(status, {}) });
        await store.ensureSession('mtb');
        expect((await store.ensureSession('mtb'))?.id).toBe('query-2');
    });

    it('represents no local patients when create returns 404', async () => {
        setup({ 'POST /mtb/queries': () => fakeResponse(404, {}) });
        expect(await store.ensureSession('mtb')).toBeNull();
        expect(store.sessions.mtb).toBeNull();
        expect(await store.getDirectory('mtb', {})).toEqual({ size: 0, entries: [] });
    });

    it('stops keep-alive when a replacement finds an empty module', async () => {
        let empty = false;

        setup({
            'POST /mtb/queries': () => empty ? fakeResponse(404, {}) : session(),
            'GET /mtb/queries/:id': () => fakeResponse(404, {}),
        });
        await store.ensureSession('mtb');
        empty = true;
        expect(await store.ensureSession('mtb')).toBeNull();
        expect(tracker.session).toBeNull();
    });

    it.each([403, 500])('propagates create status %s', async (status) => {
        setup({ 'POST /mtb/queries': () => fakeResponse(status, {}) });
        await expect(store.ensureSession('mtb')).rejects.toMatchObject({ response: { status } });
    });

    it('renews once after a 404 from the list', async () => {
        const client = setup({ 'GET /mtb/queries/:id/patient-directory': (req) => req.params.id === 'query-1' ? fakeResponse(404, {}) : { entries: [], size: 0 } });
        const result = await store.getDirectory('mtb', {});

        expect(result.entries).toEqual([]);
        expect(store.sessions.mtb?.queryId).toBe('query-2');
        expect(client.requests.filter((req) => req.url.includes('patient-directory'))).toHaveLength(2);
    });

    it('stops after one failed renewal instead of retrying indefinitely', async () => {
        const client = setup({ 'GET /mtb/queries/:id/patient-directory': () => fakeResponse(404, {}) });

        await expect(store.getDirectory('mtb', {})).rejects.toMatchObject({ response: { status: 404 } });
        expect(client.requests.filter((req) => req.url.includes('patient-directory'))).toHaveLength(2);
    });

    it('propagates lookup permission failures without recreating the session', async () => {
        const client = setup({ 'POST /mtb/queries/:id/patient-directory:lookup': () => fakeResponse(403, {}) });

        await expect(store.lookupPatient('mtb', 'psn')).rejects.toMatchObject({ response: { status: 403 } });
        expect(client.requests.filter((req) => req.url.endsWith('/queries'))).toHaveLength(1);
    });

    it.each([60_000, 60_001])('renews before one lookup by client acquisition age despite a zone-less backend timestamp (%s ms)', async (age) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));

        const original = session();
        const client = setup({ 'GET /mtb/queries/:id': () => original });

        await store.ensureSession('mtb');
        expect(store.sessions.mtb?.submittedAt).toBe('2026-12-06T12:00:00.000Z');
        vi.setSystemTime(Date.now() + age);
        await store.lookupPatient('mtb', 'psn');
        expect(client.requests.filter((req) => req.url.includes('patient-directory:lookup'))).toHaveLength(1);
        expect(client.requests.at(-1)?.url).toContain(`/${age > 60_000 ? 'query-2' : 'query-1'}/patient-directory:lookup`);
        expect(store.sessions.mtb?.queryId).toBe(age > 60_000 ? 'query-2' : 'query-1');
        expect(store.sessions.mtb?.submittedAt).toBe(age > 60_000 ? new Date().toISOString() : '2026-12-06T12:00:00.000Z');
    });

    it('renews before a hit, shares concurrent renewal and reuses it for the next search', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));

        const client = setup({
            'POST /mtb/queries/:id/patient-directory:lookup': () => ({
                entries: [{
                    id: 'short',
                    age: { value: 54, unit: 'Years' },
                    gender: { code: 'female' },
                    vitalStatus: { code: 'alive' },
                    managingSite: { code: 'UKT' },
                }],
                size: 1,
                limit: 10,
            }),
        });

        await store.ensureSession('mtb');
        vi.setSystemTime(Date.now() + 60_001);

        const results = await Promise.all([store.lookupPatient('mtb', 'short'), store.lookupPatient('mtb', 'short')]);

        expect(results.every((result) => result.entries[0]?.id === 'short')).toBe(true);
        await store.lookupPatient('mtb', 'short', client.query, true);
        expect(client.requests.filter((req) => req.url.endsWith('/queries'))).toHaveLength(2);
        expect(client.requests.filter((req) => req.url.includes(':lookup')).map((req) => new URL(req.url).pathname)).toEqual(Array(3).fill('/mtb/queries/query-2/patient-directory:lookup'));
        expect(client.requests.at(-1)?.body).toEqual({ id: 'short', exact: true });
    });

    it('sends no lookup when stale-session renewal finds no records', async () => {
        let empty = false;
        const client = setup({ 'POST /mtb/queries': () => empty ? fakeResponse(404, {}) : session() });

        await store.ensureSession('mtb');
        store.sessions.mtb!.submittedAt = new Date(Date.now() - 60_001).toISOString();
        empty = true;
        expect(await store.lookupPatient('mtb', 'short')).toEqual({ entries: [], size: 0 });
        expect(client.requests.filter((req) => req.url.includes(':lookup'))).toHaveLength(0);
    });

    it('renews before lookup even when a list session check is already running', async () => {
        const { promise, resolve: complete } = Promise.withResolvers<QueryBase>();
        const client = setup({ 'GET /mtb/queries/:id': () => promise });

        await store.ensureSession('mtb');
        store.sessions.mtb!.submittedAt = new Date(Date.now() - 60_001).toISOString();

        const list = store.getDirectory('mtb', {});
        const lookup = store.lookupPatient('mtb', 'short');

        complete(session());
        await Promise.all([list, lookup]);
        expect(client.requests.filter((req) => req.url.endsWith('/queries'))).toHaveLength(2);
        expect(client.requests.filter((req) => req.url.includes(':lookup')).map((req) => new URL(req.url).pathname)).toEqual(['/mtb/queries/query-2/patient-directory:lookup']);
    });

    it('does not repeat a lookup if its session disappears after the preflight', async () => {
        const client = setup({ 'POST /mtb/queries/:id/patient-directory:lookup': () => fakeResponse(404, {}) });

        await expect(store.lookupPatient('mtb', 'psn')).rejects.toMatchObject({ response: { status: 404 } });
        expect(client.requests.filter((req) => req.url.includes(':lookup'))).toHaveLength(1);
    });

    it('keeps sessions independent per use case and resets them and keep-alive', async () => {
        setup({ 'POST /rd/queries': () => session('rd-query') });
        await store.ensureSession('mtb');
        await store.ensureSession('rd');
        expect(Object.keys(store.sessions)).toEqual(['mtb', 'rd']);
        store.reset();
        expect(store.sessions).toEqual({});
        expect(tracker.session).toBeNull();
        expect((await store.ensureSession('mtb'))?.id).toBe('query-2');
    });

    it('does not repopulate state after reset during a create', async () => {
        const { promise, resolve: complete } = Promise.withResolvers<QueryBase>();
        let started = false;

        setup({
            'POST /mtb/queries': () => {
                started = true;

                return promise;
            },
        });

        const result = store.ensureSession('mtb');

        while (!started) {
            await Promise.resolve();
        }

        store.reset();
        complete(session());
        await expect(result).rejects.toThrow('Session reset');
        expect(store.sessions).toEqual({});
    });
});
