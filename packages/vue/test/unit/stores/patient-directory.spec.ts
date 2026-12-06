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
        expect(await store.getPatientMatches('mtb', {})).toEqual({ size: 0, entries: [] });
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

    it.each(['list', 'lookup'])('renews once after a 404 from %s', async (operation) => {
        const client = setup({
            'GET /mtb/queries/:id/patient-matches': (req) => req.params.id === 'query-1' ? fakeResponse(404, {}) : { entries: [], size: 0 },
            'POST /mtb/queries/:id/patient-matches:lookup': (req) => req.params.id === 'query-1' ? fakeResponse(404, {}) : { entries: [], size: 0 },
        });
        const result = operation === 'list' ? await store.getPatientMatches('mtb', {}) : await store.lookupPatient('mtb', 'psn');

        expect(result.entries).toEqual([]);
        expect(store.sessions.mtb?.queryId).toBe('query-2');
        expect(client.requests.filter((req) => req.url.includes('patient-matches'))).toHaveLength(2);
    });

    it('stops after one failed renewal instead of retrying indefinitely', async () => {
        const client = setup({ 'GET /mtb/queries/:id/patient-matches': () => fakeResponse(404, {}) });

        await expect(store.getPatientMatches('mtb', {})).rejects.toMatchObject({ response: { status: 404 } });
        expect(client.requests.filter((req) => req.url.includes('patient-matches'))).toHaveLength(2);
    });

    it('propagates lookup permission failures without recreating the session', async () => {
        const client = setup({ 'POST /mtb/queries/:id/patient-matches:lookup': () => fakeResponse(403, {}) });

        await expect(store.lookupPatient('mtb', 'psn')).rejects.toMatchObject({ response: { status: 403 } });
        expect(client.requests.filter((req) => req.url.endsWith('/queries'))).toHaveLength(1);
    });

    it.each([60_000, 60_001])('renews a miss by client acquisition age despite a zone-less backend timestamp (%s ms)', async (age) => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-06T12:00:00Z'));

        const original = session();
        const client = setup({ 'GET /mtb/queries/:id': () => original });

        await store.ensureSession('mtb');
        expect(store.sessions.mtb?.submittedAt).toBe('2026-12-06T12:00:00.000Z');
        vi.setSystemTime(Date.now() + age);
        await store.lookupPatient('mtb', 'psn');
        expect(client.requests.filter((req) => req.url.includes('patient-matches:lookup'))).toHaveLength(age > 60_000 ? 2 : 1);
        expect(store.sessions.mtb?.queryId).toBe(age > 60_000 ? 'query-2' : 'query-1');
        expect(store.sessions.mtb?.submittedAt).toBe(age > 60_000 ? new Date().toISOString() : '2026-12-06T12:00:00.000Z');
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
