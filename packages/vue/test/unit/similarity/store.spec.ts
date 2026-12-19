import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { enableAutoUnmount, flushPromises } from '@vue/test-utils';

import {
    defineComponent,
    h,
} from 'vue';

import {
    type EffectiveProfile,
    type ExplanationResult,
    type SearchResult,
    SimilarityAPI,
} from '@dnpm-dip/http-kit';

import { buildExplanationRequest, rerank } from '@dnpm-dip/kit';

import {
    createSimilarityRegistry,
} from '../../../src/components/core/similarity';

import { mountComponent } from '../../../src/testing';

import {
    apiFor,
    cases,
} from './helpers';

import { createSimilarityWorkspaceStore } from '../../../src/stores/similarity-workspace/module';

import { injectStore as injectAuthStore } from '@authup/client-web-kit';

import { createFakeClient, fakeResponse } from '@dnpm-dip/http-kit/testing';

import { injectSimilarityWorkspaceStore } from '../../../src/stores/similarity-workspace/singleton';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('SimilarityWorkspaceStore', () => {
    const stale = 'Die Daten haben sich seit der Suche geändert. Bitte neu suchen.';

    describe.each(cases)('SimilarityWorkspaceStore', (fixture) => {
        async function setup() {
            const registry = createSimilarityRegistry();
            const store = createSimilarityWorkspaceStore({ registry });
            const { api } = apiFor(fixture);

            await store.load(api, fixture.config.useCase, fixture.view.patientId);

            const row = store.result.value!.results[0];
            const response = {
                ...structuredClone(fixture.explained),
                request: structuredClone(store.ranked.value!),
                row: {
                    ...structuredClone(fixture.explained.row),
                    patientId: row.patientId,
                    rank: row.rank,
                    label: row.label,
                },
            };

            api.explain.mockResolvedValue(response);

            return {
                registry,
                store,
                api,
                row,
                response,
            };
        }
        it('should send one exact explanation request per open without caching', async () => {
            const {
                store,
                api,
                row,
            } = await setup();

            for (let count = 1; count <= 2; count++) {
                await store.openComparison(row);
                expect(api.explain).toHaveBeenCalledTimes(count);

                const expected = buildExplanationRequest({
                    useCase: fixture.config.useCase,
                    indexPatientId: fixture.view.patientId,
                    descriptor: fixture.descriptor,
                    profile: store.applied.value!,
                    ranked: store.ranked.value!,
                    filters: fixture.config.filters,
                    queryFeatures: fixture.result.queryFeatures,
                    patientId: row.patientId,
                });

                expect(JSON.stringify(api.explain.mock.calls.at(-1)![0])).toBe(JSON.stringify(expected));

                const applied = store.applied.value!;
                const exact = `{"contract":"v0.3","useCase":"${fixture.config.useCase}","indexPatientId":"${fixture.view.patientId}","metric":"${applied.metric}","preset":"${applied.preset}","parameters":{},"featureStates":${JSON.stringify(applied.featureStates)},"minLabel":"${applied.minLabel}","limit":${applied.limit},"rerank":{},"patientId":"${row.patientId}"}`;

                expect(JSON.stringify(api.explain.mock.calls.at(-1)![0])).toBe(exact);
                expect(api.explain.mock.calls.at(-1)![0].rerank).toEqual({});
                expect(store.comparison.value?.status).toBe('ready');
                store.closeComparison();
            }
        });
        it.each(['patientId', 'rank', 'label', 'request', '404'] as const)('should mark %s stale without changing workspace status or message', async (member) => {
            const {
                store,
                api,
                row,
                response,
            } = await setup();
            const status = store.status.value;
            const message = store.message.value;

            if (member === '404') {
                api.explain.mockRejectedValue({ status: 404 });
            } else {
                if (member === 'request') {
                    response.request.limit++;
                } else if (member === 'rank') {
                    response.row.rank++;
                } else {
                    response.row[member] += '-changed';
                }

                api.explain.mockResolvedValue(response);
            }

            await store.openComparison(row);
            expect(store.comparison.value?.status).toBe('stale');
            expect(store.comparison.value?.message).toBe(stale);
            expect(store.comparison.value?.explained).toBeNull();
            expect(store.status.value).toBe(status);
            expect(store.message.value).toBe(message);
        });
        it.each([500, 'contract', 'malformed'])('should isolate comparison error %s', async (failure) => {
            const {
                store,
                api,
                row,
                response,
            } = await setup();

            store.message.value = 'Workspace message';

            if (failure === 500) {
                api.explain.mockRejectedValue({ status: 500 });
            } else {
                api.explain.mockResolvedValue(failure === 'contract' ? { ...response, contract: 'v0.2' } : {} as ExplanationResult);
            }

            await store.openComparison(row);
            expect(store.comparison.value?.status).toBe('error');
            expect(store.comparison.value?.message).toBe(failure === 'contract' ? 'Portal und Server passen nicht zusammen. Bitte den Support informieren.' : 'Der Vergleich konnte nicht geladen werden.');
            expect(store.status.value).toBe('current');
            expect(store.message.value).toBe('Workspace message');
        });
        it.each(['close', 'load', 'metric', 'reset'] as const)('should ignore a late response after %s', async (action) => {
            const {
                store,
                api,
                row,
                response,
            } = await setup();
            const held = Promise.withResolvers<ExplanationResult>();

            api.explain.mockReturnValueOnce(held.promise);

            const pending = store.openComparison(row);

            expect(store.comparison.value?.status).toBe('loading');

            if (action === 'close') {
                store.closeComparison();
            } else if (action === 'load') {
                await store.load(api, fixture.config.useCase, 'another-patient');
            } else if (action === 'metric') {
                await store.setMetric(fixture.descriptor.id);
            } else {
                store.reset();
            }

            expect(store.comparison.value).toBeNull();
            held.resolve(response);
            await pending;
            expect(store.comparison.value).toBeNull();
        });
        it('should close on config failure after opening and ignore the late explanation', async () => {
            const {
                store,
                api,
                row,
                response,
            } = await setup();
            const held = Promise.withResolvers<ExplanationResult>();

            api.explain.mockReturnValueOnce(held.promise);

            const opening = store.openComparison(row);
            const { api: failingAPI } = apiFor(fixture);

            failingAPI.getConfig.mockRejectedValue({ status: 500 });
            await store.load(failingAPI, fixture.config.useCase === 'MTB' ? 'RD' : 'MTB', 'another-patient');
            expect(failingAPI.getConfig).toHaveBeenCalled();
            expect(store.status.value).toBe('error');
            expect(store.comparison.value).toBeNull();
            held.resolve(response);
            await opening;
            expect(store.comparison.value).toBeNull();
        });
        it('should keep B ready when A answers last', async () => {
            const {
                store,
                api,
                row,
                response,
            } = await setup();
            const held = Promise.withResolvers<ExplanationResult>();
            const second = { ...row, patientId: 'second-candidate' };

            api.explain.mockReturnValueOnce(held.promise);

            const opening = store.openComparison(row);

            api.explain.mockResolvedValueOnce({ ...response, row: { ...response.row, patientId: second.patientId } });
            await store.openComparison(second);
            expect(store.comparison.value?.row.patientId).toBe(second.patientId);
            expect(store.comparison.value?.status).toBe('ready');
            held.resolve(response);
            await opening;
            expect(store.comparison.value?.row.patientId).toBe(second.patientId);
            expect(store.comparison.value?.explained?.patientId).toBe(second.patientId);
            expect(store.comparison.value?.status).toBe('ready');
        });
        it('should open an error for the clicked row when the search context is missing', async () => {
            const { store, row } = await setup();

            store.ranked.value = null;
            await store.openComparison(row);
            expect(store.comparison.value?.row).toEqual(row);
            expect(store.comparison.value?.status).toBe('error');
        });
        it.each(['search-first', 'explanation-first'])('should keep the captured row and request on result adoption: %s', async (order) => {
            const {
                store,
                api,
                row,
                response,
            } = await setup();
            const explanation = Promise.withResolvers<ExplanationResult>();
            const search = Promise.withResolvers<typeof fixture.result>();

            api.search.mockReturnValueOnce(search.promise);

            const searching = store.setLimit(7);

            api.explain.mockReturnValueOnce(explanation.promise);

            const opening = store.openComparison(row);
            const captured = structuredClone(store.comparison.value!);
            const adopt = async () => {
                search.resolve({ ...fixture.result, request: { ...fixture.result.request, limit: 7 } });
                await searching;
            };
            const explain = async () => {
                explanation.resolve(response);
                await opening;
            };

            if (order === 'search-first') {
                await adopt();
                await explain();
            } else {
                await explain();
                await adopt();
            }

            expect(store.ranked.value?.limit).toBe(7);
            expect(store.comparison.value).toMatchObject({
                row: captured.row,
                request: captured.request,
                ranked: captured.ranked,
                status: 'ready',
            });
            api.explain.mockRejectedValueOnce({ status: 500 });
            await store.retryComparison();
            expect(api.explain.mock.calls.at(-1)![0]).toEqual(captured.request);
            expect(store.comparison.value?.ranked).toEqual(captured.ranked);
        });
        it('should retain ranked after a failed re-query and explain the shown profile', async () => {
            const {
                store,
                api,
                row,
            } = await setup();
            const ranked = structuredClone(store.ranked.value);

            api.search.mockRejectedValueOnce({ status: 500 });
            await store.setLimit(7);
            expect(store.ranked.value).toEqual(ranked);
            await store.openComparison(row);
            expect(store.comparison.value?.ranked).toEqual(ranked);
            expect(store.comparison.value?.request.limit).toBe(ranked!.limit);
            expect(store.status.value).toBe('error');
        });
        it('should retry 503 five times one second apart only while current', async () => {
            const {
                store,
                api,
                row,
            } = await setup();

            vi.useFakeTimers();

            try {
                api.explain.mockRejectedValue({ status: 503 });

                const pending = store.openComparison(row);

                await vi.advanceTimersByTimeAsync(4999);
                expect(api.explain).toHaveBeenCalledTimes(5);
                await vi.advanceTimersByTimeAsync(1);
                await pending;
                expect(api.explain).toHaveBeenCalledTimes(6);
                expect(store.comparison.value?.status).toBe('error');
                expect(store.status.value).toBe('current');

                const retry = store.retryComparison();

                await flushPromises();
                store.closeComparison();
                await vi.advanceTimersByTimeAsync(5000);
                await retry;
                expect(api.explain).toHaveBeenCalledTimes(7);
                expect(store.comparison.value).toBeNull();
            } finally {
                vi.useRealTimers();
            }
        });
    });
});

describe('SimilarityWorkspaceStore', () => {
    describe.each(cases.filter((fixture) => fixture.result.pool))('SimilarityWorkspaceStore', (fixture) => {
        it('should explain a pool entrant with the raised weight and keep ranked after failed search', async () => {
            const registry = createSimilarityRegistry();
            const store = createSimilarityWorkspaceStore({ registry });
            const { api, result } = apiFor(fixture);
            const entrant = structuredClone(result.pool!.entries.at(-1)!);

            entrant.patientId = 'pool-only-candidate';
            entrant.label = fixture.descriptor.labels[0].id;
            result.pool!.entries.push(entrant);
            result.results = result.results.filter((r) => r.patientId !== entrant.patientId);

            const aggregator = { ...registry.aggregators.get(fixture.descriptor.aggregation.kind) };

            vi.spyOn(registry.aggregators, 'get').mockReturnValue(aggregator);

            vi.spyOn(aggregator, 'needsRequery').mockReturnValue(false);

            const aggregate = aggregator.aggregate.bind(aggregator);

            vi.spyOn(aggregator, 'aggregate').mockImplementation((r, p, d) => ({ ...aggregate(r, p, d), S: r.patientId === entrant.patientId ? 1 : 0 }));
            await store.load(api, fixture.config.useCase, fixture.view.patientId);

            const weight = fixture.descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP' && p.options!.some((o) => Number(o.value) > Number(store.applied.value!.parameters[p.id])))!;
            const raised = weight.options!.find((o) => Number(o.value) > Number(store.applied.value!.parameters[weight.id]))!.value;

            await store.setParameter(weight.id, raised);
            expect(api.search).toHaveBeenCalledTimes(1);

            const row = store.result.value!.results.find((r) => r.patientId === entrant.patientId)!;

            expect(row).toBeDefined();
            expect(store.ranked.value?.parameters[weight.id]).toEqual(raised);
            await store.openComparison(row);
            expect(api.explain.mock.calls.at(-1)![0].rerank).toEqual({ [weight.id]: raised });

            const expected = buildExplanationRequest({
                useCase: fixture.config.useCase,
                indexPatientId: fixture.view.patientId,
                descriptor: fixture.descriptor,
                profile: store.applied.value!,
                ranked: store.ranked.value!,
                filters: fixture.config.filters,
                queryFeatures: fixture.result.queryFeatures,
                patientId: row.patientId,
            });

            expect(JSON.stringify(api.explain.mock.calls.at(-1)![0])).toBe(JSON.stringify(expected));

            const ranked = structuredClone(store.ranked.value);

            api.search.mockRejectedValueOnce({ status: 500 });
            await store.setLimit(9);
            expect(store.ranked.value).toEqual(ranked);
        });
    });
});

describe('SimilarityWorkspaceStore', () => {
    const sample = cases[0];

    describe('SimilarityWorkspaceStore', () => {
        it('should retain a cached failure when a workspace probe is superseded during backoff', async () => {
            vi.useFakeTimers();

            try {
                let status = 500;
                const client = createFakeClient({ handlers: { 'GET /mtb/similarity/config': () => fakeResponse(status) } });
                const api = new SimilarityAPI({ client, useCase: 'mtb' });
                const store = createSimilarityWorkspaceStore();

                await store.ensureConfig(api, 'MTB');
                status = 503;

                const pending = store.load(api, 'MTB', sample.view.patientId);

                await vi.advanceTimersByTimeAsync(0);
                expect(client.requests).toHaveLength(2);
                store.clearResult();
                await vi.advanceTimersByTimeAsync(1000);
                await pending;
                await store.ensureConfig(api, 'MTB');
                expect(client.requests).toHaveLength(2);
                expect(store.availability.value.MTB).toBe('error');
                expect(store.isEntryVisible('MTB')).toBe(false);
            } finally {
                vi.useRealTimers();
            }
        });
        it('should retain a cached failure when a workspace probe is unauthenticated', async () => {
            let status = 500;
            const client = createFakeClient({ handlers: { 'GET /mtb/similarity/config': () => fakeResponse(status) } });
            const api = new SimilarityAPI({ client, useCase: 'mtb' });
            const store = createSimilarityWorkspaceStore();

            await store.ensureConfig(api, 'MTB');
            status = 401;
            await store.load(api, 'MTB', sample.view.patientId);
            expect(client.requests).toHaveLength(2);
            await store.ensureConfig(api, 'MTB');
            expect(client.requests).toHaveLength(2);
            expect(store.availability.value.MTB).toBe('error');
            expect(store.isEntryVisible('MTB')).toBe(false);
        });
        it.each([400, 403, 404, 500, 503])('should cache a failed configuration probe with HTTP %s until reset', async (status) => {
            const client = createFakeClient({ handlers: { 'GET /mtb/similarity/config': () => fakeResponse(status) } });
            const api = new SimilarityAPI({ client, useCase: 'mtb' });
            const store = createSimilarityWorkspaceStore();

            await store.ensureConfig(api, 'MTB');
            store.clearResult();
            await store.ensureConfig(api, 'MTB');
            expect(client.requests).toHaveLength(1);
            expect(store.availability.value.MTB).toBe([403, 404].includes(status) ? 'no' : 'error');
            store.reset();
            await store.ensureConfig(api, 'MTB');
            expect(client.requests).toHaveLength(2);
        });
        it.each([new Error('Network error'), { code: 'ETIMEDOUT' }, { status: 502 }])('should hide entries after a transient probe failure and recover on load (%j)', async (error) => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore();

            api.getConfig.mockRejectedValueOnce(error);
            await store.ensureConfig(api, 'MTB');
            await store.ensureConfig(api, 'MTB');
            expect(api.getConfig).toHaveBeenCalledTimes(1);
            expect(store.availability.value.MTB).toBe('error');
            expect(store.isEntryVisible('MTB')).toBe(false);
            await store.load(api, 'MTB', sample.view.patientId);
            expect(api.getConfig).toHaveBeenCalledTimes(2);
            expect(store.status.value).toBe('current');
        });
        it('should not cache an unauthenticated probe', async () => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore();

            api.getConfig.mockRejectedValueOnce({ status: 401 });
            await store.ensureConfig(api, 'MTB');
            expect(store.availability.value.MTB).toBeUndefined();
            await store.ensureConfig(api, 'MTB');
            expect(api.getConfig).toHaveBeenCalledTimes(2);
            expect(store.isEntryVisible('MTB')).toBe(true);
        });
        it.each([403, 500])('should ignore a superseded probe failure with HTTP %s', async (status) => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore();
            const response = Promise.withResolvers<typeof sample.config>();

            api.getConfig.mockReturnValueOnce(response.promise);

            const first = store.load(api, 'MTB', sample.view.patientId);

            store.clearResult();
            response.reject({ status });
            await first;
            expect(store.availability.value.MTB).toBeUndefined();
            await store.load(api, 'MTB', sample.view.patientId);
            expect(api.getConfig).toHaveBeenCalledTimes(2);
            expect(store.status.value).toBe('current');
        });
        it('should retain the newer configuration when an older probe finishes later', async () => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore();
            const response = Promise.withResolvers<typeof sample.config>();

            api.getConfig.mockReturnValueOnce(response.promise);

            const first = store.load(api, 'MTB', 'old-patient');

            await store.load(api, 'MTB', sample.view.patientId);
            response.reject({ status: 403 });
            await first;
            expect(store.availability.value.MTB).toBe('yes');
            expect(store.status.value).toBe('current');
            await store.ensureConfig(api, 'MTB');
            expect(api.getConfig).toHaveBeenCalledTimes(2);
        });
        it('should not cache a superseded configuration retry during backoff', async () => {
            vi.useFakeTimers();

            try {
                const { api } = apiFor(sample);
                const store = createSimilarityWorkspaceStore();

                api.getConfig.mockRejectedValueOnce({ status: 503 });

                const pending = store.load(api, 'MTB', sample.view.patientId);

                await vi.advanceTimersByTimeAsync(0);
                store.clearResult();
                await vi.advanceTimersByTimeAsync(1000);
                await pending;
                expect(store.availability.value.MTB).toBeUndefined();
                await store.ensureConfig(api, 'MTB');
                expect(api.getConfig).toHaveBeenCalledTimes(2);
                expect(store.isEntryVisible('MTB')).toBe(true);
            } finally {
                vi.useRealTimers();
            }
        });
        it('should cache a contract mismatch as not enabled', async () => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore();

            api.getConfig.mockResolvedValueOnce({ ...sample.config, contract: 'incompatible' } as never);
            await store.ensureConfig(api, 'MTB');
            await store.load(api, 'MTB', sample.view.patientId);
            expect(api.getConfig).toHaveBeenCalledTimes(1);
            expect(store.availability.value.MTB).toBe('no');
            expect(store.message.value).toContain('nicht freigeschaltet');
        });
        it('should retain a failed search message after replacing feature choices with a preset', async () => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore();

            await store.load(api, 'MTB', sample.view.patientId);

            const feature = sample.view.queryFeatures.find((entry) => entry.settable)!;

            await store.setFeatureState(feature.id, 'MUST');
            api.search.mockRejectedValueOnce(new Error('Suche fehlgeschlagen'));
            await store.setPreset(sample.descriptor.presets.find((preset) => preset.id !== store.profile.value!.preset)!.id);
            expect(store.status.value).toBe('error');
            expect(store.message.value).toBe('Die Suche konnte nicht ausgeführt werden.');
            expect(store.message.value).not.toContain('ersetzt');
        });
    });
});

describe('SimilarityWorkspaceStore', () => {
    const sample = cases[0];

    it('should clear workspace data and cached availability when authentication ends', async () => {
        const { api } = apiFor(sample);
        let auth!: ReturnType<typeof injectAuthStore>;
        const host = defineComponent({ setup: () => () => h('div') });
        const { wrapper, pinia } = mountComponent(host, {}, {}, {
            onApp(app) {
                auth = injectAuthStore(undefined, app);
            },
        });

        await flushPromises();

        const store = injectSimilarityWorkspaceStore(wrapper.vm.$.appContext.app)(pinia);

        auth.accessToken = 'session-token';
        await store.load(api, 'MTB', sample.view.patientId);
        await store.openComparison(store.result!.results[0]!);
        expect(store.availability.MTB).toBe('yes');
        expect(store.result).not.toBeNull();
        expect(store.comparison).not.toBeNull();

        await auth.logout({ revoke: false });

        expect(store.result).toBeNull();
        expect(store.view).toBeNull();
        expect(store.profile).toBeNull();
        expect(store.comparison).toBeNull();
        expect(store.availability).toEqual({});
        await store.ensureConfig(api, 'MTB');
        expect(api.getConfig).toHaveBeenCalledTimes(2);
    });
});

describe('SimilarityWorkspaceStore', () => {
    const fixture = cases[0];

    describe.each(['Suche', 'Laden'])('SimilarityWorkspaceStore', (operation) => {
        it.each([undefined, 500])('should use German fallback for status %s', async (status) => {
            const { api } = apiFor(fixture);
            const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });
            const error = { message: 'English transport text', response: { status } };

            if (operation === 'Suche') {
                api.search.mockRejectedValue(error);
            } else {
                api.getIndexPatient.mockRejectedValue(error);
            }

            await store.load(api, 'MTB', fixture.view.patientId);
            expect(store.message.value).toBe(operation === 'Suche' ? 'Die Suche konnte nicht ausgeführt werden.' : 'Die Daten konnten nicht geladen werden.');
        });
    });
});

describe('SimilarityWorkspaceStore', () => {
    describe.each(cases)('SimilarityWorkspaceStore', (sample) => {
        it('should send exact preset and non-weight override request strings', async () => {
            const { api } = apiFor(sample);
            const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

            await store.load(api, sample.config.useCase, sample.view.patientId);

            const preset = sample.descriptor.presets[0];
            const expected = `{"contract":"v0.3","useCase":"${sample.config.useCase}","indexPatientId":"${sample.view.patientId}","metric":"${sample.descriptor.id}","preset":"${preset.id}","parameters":{},"minLabel":"${store.minLabel.value}","limit":${store.limit.value}}`;

            await store.setPreset(preset.id);
            expect(JSON.stringify(api.search.mock.calls.at(-1)![0])).toBe(expected);

            const spec = sample.descriptor.parameters.find((p) => p.kind !== 'WEIGHT_STEP' && p.visibility !== 'HIDDEN');

            if (!spec) {
                expect(sample.descriptor.parameters.filter((p) => p.visibility !== 'HIDDEN')).toHaveLength(0);

                return;
            }

            const current = store.profile.value!.parameters[spec.id];
            let value: unknown;

            if (spec.options) {
                value = spec.options.find((option) => option.value !== current)!.value;
            } else if (spec.kind === 'BOOLEAN') {
                value = !current;
            } else {
                value = Number(current) + (spec.step ?? 1);
            }

            const parameters = { [spec.id]: value };
            const states = JSON.stringify(store.profile.value!.featureStates);
            const full = `{"contract":"v0.3","useCase":"${sample.config.useCase}","indexPatientId":"${sample.view.patientId}","metric":"${sample.descriptor.id}","preset":"${preset.id}","parameters":${JSON.stringify(parameters)},"featureStates":${states},"minLabel":"${store.minLabel.value}","limit":${store.limit.value}}`;

            await store.setParameter(spec.id, value);
            expect(JSON.stringify(api.search.mock.calls.at(-1)![0])).toBe(full);
        });
    });
});

describe('SimilarityWorkspaceStore', () => {
    const fixture = cases[0];

    it('should requery after a rerank failure and expose server issues without rejecting', async () => {
        const { api } = apiFor(fixture);
        const registry = createSimilarityRegistry();
        const store = createSimilarityWorkspaceStore({ registry });

        await store.load(api, 'MTB', fixture.view.patientId);

        const aggregator = { ...registry.aggregators.get('WEIGHTED_SUM'), needsRequery: () => false };

        vi.spyOn(registry.aggregators, 'get').mockReturnValue(aggregator);

        const weights = fixture.descriptor.parameters.filter((p) => p.kind === 'WEIGHT_STEP');

        for (const weight of weights.slice(1)) {
            await store.setParameter(weight.id, 0);
        }

        api.search.mockRejectedValueOnce({ response: { status: 400, data: { issues: [{ details: 'Ein Gewicht muss positiv sein.' }] } } });
        await expect(store.setParameter(weights[0].id, 0)).resolves.toBeUndefined();
        expect(api.search).toHaveBeenCalledTimes(2);
        expect(store.status.value).toBe('error');
        expect(store.message.value).toBe('Ein Gewicht muss positiv sein.');
    });
    it('should share caches and sites for lower-case use cases and send uppercase requests', async () => {
        const { api } = apiFor(fixture);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });
        const site = {
            getItems: vi.fn(async () => ({
                local: {
                    code: 'own',
                    system: '',
                    display: '',
                },
                others: [],
            })),
        };

        await store.ensureConfig(api, 'mtb');
        await store.ensureConfig(api, 'MTB');
        expect(api.getConfig).toHaveBeenCalledTimes(1);
        await store.ensureLocalSite(site, 'mtb');
        await store.ensureLocalSite(site, 'MTB');
        expect(site.getItems).toHaveBeenCalledExactlyOnceWith('mtb');
        expect(store.isEntryVisible('mtb', 'own')).toBe(true);
        expect(store.isEntryVisible('MTB', 'own')).toBe(true);
        await store.load(api, 'mtb', fixture.view.patientId);
        expect(api.search.mock.calls[0][0].useCase).toBe('MTB');
    });
    it('should retry transient configuration failures and recover on another load', async () => {
        vi.useFakeTimers();

        try {
            const { api } = apiFor(fixture);
            const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

            api.getConfig.mockRejectedValue({ status: 503 });

            const pending = store.load(api, 'mtb', fixture.view.patientId);

            await vi.advanceTimersByTimeAsync(4999);
            expect(api.getConfig).toHaveBeenCalledTimes(5);
            await vi.advanceTimersByTimeAsync(1);
            await pending;
            expect(api.getConfig).toHaveBeenCalledTimes(6);
            expect(store.message.value).toBe('Die Suche nach ähnlichen Patienten ist gerade nicht erreichbar.');
            expect(store.availability.value.MTB).toBe('error');
            api.getConfig.mockResolvedValue(fixture.config);
            await store.load(api, 'mtb', fixture.view.patientId);
            expect(store.status.value).toBe('current');
            expect(api.getConfig).toHaveBeenCalledTimes(7);
            store.reset();
            api.getConfig.mockRejectedValue({ status: 403 });
            await store.load(api, 'mtb', fixture.view.patientId);
            expect(store.message.value).toBe('Die Suche nach ähnlichen Patienten ist an diesem Standort nicht freigeschaltet.');
        } finally {
            vi.useRealTimers();
        }
    });
    it('should preserve the index view request when parameters change during the first search', async () => {
        const { api } = apiFor(fixture);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });
        const pendingResponse = Promise.withResolvers<typeof fixture.result>();

        api.search.mockReturnValueOnce(pendingResponse.promise);

        const pending = store.load(api, 'MTB', fixture.view.patientId);

        await flushPromises();

        const original = structuredClone(store.view.value!.request);
        const spec = fixture.descriptor.parameters.find((p) => p.kind === 'ENUM')!;

        await store.setParameter(spec.id, spec.options!.find((o) => o.value !== original.parameters[spec.id])!.value);
        expect(store.view.value!.request).toEqual(original);
        pendingResponse.resolve(fixture.result);
        await pending;
    });
    it.each(['setParameter', 'setPreset', 'setFeatureState', 'setMinLabel', 'setLimit', 'apply'] as const)('should handle unexpected errors in %s without rejecting', async (action) => {
        const { api } = apiFor(fixture);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

        await store.load(api, 'MTB', fixture.view.patientId);
        Object.defineProperty(store.descriptor.value!, 'constraints', {
            get() {
                throw new Error('English plugin failure');
            },
        });

        const actions = {
            setParameter: () => store.setParameter('weight.entity', 1),
            setPreset: () => store.setPreset(fixture.view.defaultPreset),
            setFeatureState: () => store.setFeatureState(fixture.view.queryFeatures.find((f) => f.settable)!.id, 'IGNORE'),
            setMinLabel: () => store.setMinLabel(fixture.view.request.minLabel),
            setLimit: () => store.setLimit(2),
            apply: () => store.apply(),
        };

        await expect(actions[action]()).resolves.toBeUndefined();
        expect(store.status.value).toBe('error');
        expect(store.message.value).toBe('Die Suche konnte nicht ausgeführt werden.');
    });
});

describe('SimilarityWorkspaceStore', () => {
    describe.each(cases)('SimilarityWorkspaceStore', (fixture) => {
        it('should adopt the server request and requery every non-weight change', async () => {
            const { api } = apiFor(fixture);
            const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

            await store.load(api, fixture.config.useCase, fixture.view.patientId);
            expect(store.applied.value).toEqual(store.result.value!.request);
            expect(api.search).toHaveBeenCalledTimes(1);

            const spec = fixture.descriptor.parameters.find((p) => p.kind !== 'WEIGHT_STEP' && p.visibility !== 'HIDDEN');

            if (spec) {
                await store.setParameter(spec.id, spec.default);
                expect(api.search).toHaveBeenCalledTimes(2);
            }

            const before = api.search.mock.calls.length;

            await store.setMinLabel(fixture.descriptor.labels[0].id);
            await store.setLimit(7);
            await store.setPreset(fixture.descriptor.presets[0].id);
            expect(api.search).toHaveBeenCalledTimes(before + 3);
            expect(store.profile.value!.featureStates).toEqual(fixture.view.presetFeatureStates[fixture.descriptor.presets[0].id] ?? {});

            const last = api.search.mock.calls.at(-1)![0];

            expect(last.parameters).toEqual({});
            expect(last).not.toHaveProperty('featureStates');
        });
        it('should use the aggregator only on weight changes and use kit rerank', async () => {
            const { api } = apiFor(fixture);
            const registry = createSimilarityRegistry();
            const store = createSimilarityWorkspaceStore({ registry });

            await store.load(api, fixture.config.useCase, fixture.view.patientId);

            const weight = fixture.descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP');

            if (!weight) {
                expect(store.descriptor.value!.parameters.some((p) => p.kind === 'WEIGHT_STEP')).toBe(false);

                return;
            }

            const aggregator = { ...registry.aggregators.get(fixture.descriptor.aggregation.kind) };

            vi.spyOn(registry.aggregators, 'get').mockReturnValue(aggregator);

            const decision = vi.spyOn(aggregator, 'needsRequery').mockReturnValue(false);

            await store.setParameter(weight.id, 1);
            expect(api.search).toHaveBeenCalledTimes(1);
            expect(store.result.value!.results).toEqual(rerank(fixture.result.pool!, store.profile.value!, fixture.descriptor, aggregator));
            expect(store.requeryReason.value).toBe('Reihenfolge aktualisiert');
            decision.mockReturnValue(true);
            await store.setParameter(weight.id, 2);
            expect(api.search).toHaveBeenCalledTimes(2);
            decision.mockImplementation(() => {
                throw new RangeError('weights');
            });
            await store.setParameter(weight.id, 0);
            expect(api.search).toHaveBeenCalledTimes(3);
        });
    });
});

describe('SimilarityWorkspaceStore', () => {
    function setup(index = 0) {
        const fixture = cases[index];
        const registry = createSimilarityRegistry();
        const store = createSimilarityWorkspaceStore({ registry });

        return {
            fixture,
            registry,
            store,
            ...apiFor(fixture),
        };
    }
    it('should adopt only the latest response and discard responses after reset', async () => {
        const {
            store,
            api,
            fixture,
        } = setup();

        await store.load(api, fixture.config.useCase, fixture.view.patientId);

        let deferred = Promise.withResolvers<SearchResult>();

        api.search.mockImplementationOnce(() => deferred.promise);

        const pending = store.setLimit(8);

        await store.setLimit(9);

        const current = store.applied.value;

        deferred.resolve({ ...fixture.result, request: { ...fixture.result.request, limit: 8 } });
        await pending;
        expect(store.applied.value).toEqual(current);
        deferred = Promise.withResolvers<SearchResult>();
        api.search.mockImplementationOnce(() => deferred.promise);

        const pendingReset = store.setLimit(10);

        store.reset();
        deferred.resolve(fixture.result);
        await pendingReset;
        expect(store.result.value).toBeNull();
        expect(store.status.value).toBe('idle');
    });
    it('should retry 503 five times one second apart and report exhaustion', async () => {
        vi.useFakeTimers();

        try {
            const {
                store,
                api,
                fixture,
            } = setup();

            api.search.mockRejectedValue({ response: { status: 503 } });

            const pending = store.load(api, fixture.config.useCase, fixture.view.patientId);

            await vi.advanceTimersByTimeAsync(4999);
            expect(api.search).toHaveBeenCalledTimes(5);
            await vi.advanceTimersByTimeAsync(1);
            await pending;
            expect(api.search).toHaveBeenCalledTimes(6);
            expect(store.status.value).toBe('error');
            api.search.mockRejectedValueOnce({ status: 503 }).mockResolvedValue(fixture.result);

            const retry = store.apply();

            await vi.advanceTimersByTimeAsync(1000);
            await retry;
            expect(store.status.value).toBe('current');
        } finally {
            vi.useRealTimers();
        }
    });
    it('should share config probes and cache failures except unauthenticated responses', async () => {
        const {
            store,
            api,
            fixture,
        } = setup();

        await Promise.all([store.ensureConfig(api, 'MTB'), store.ensureConfig(api, 'MTB')]);
        expect(api.getConfig).toHaveBeenCalledTimes(1);
        expect(store.isEntryVisible('MTB')).toBe(true);
        store.reset();

        for (const code of [403, 404, 401, 503]) {
            store.reset();
            api.getConfig.mockClear().mockRejectedValue({ status: code });
            await store.ensureConfig(api, 'MTB');
            await store.ensureConfig(api, 'MTB');
            expect(api.getConfig).toHaveBeenCalledTimes(code === 401 ? 2 : 1);

            const availability = code === 503 ? 'error' : 'no';

            expect(store.availability.value.MTB).toBe(code === 401 ? undefined : availability);
            expect(store.isEntryVisible('MTB')).toBe(false);
        }

        for (const config of [{}, { ...fixture.config, contract: 'v9' }]) {
            store.reset();
            api.getConfig.mockClear().mockResolvedValue(config as typeof fixture.config);
            await store.ensureConfig(api, 'MTB');
            await store.ensureConfig(api, 'MTB');
            expect(api.getConfig).toHaveBeenCalledTimes(1);
            expect(store.availability.value.MTB).toBe('no');
        }

        store.reset();
        api.getConfig.mockResolvedValue(fixture.config);
        await store.ensureConfig(api, 'MTB');

        const site = {
            getItems: vi.fn(async () => ({
                local: {
                    code: 'own',
                    system: '',
                    display: '',
                },
                others: [],
            })),
        };

        await store.ensureLocalSite(site, 'MTB');
        expect(store.isEntryVisible('MTB', 'other')).toBe(false);
        expect(store.isEntryVisible('MTB', 'own')).toBe(true);
        store.reset();
        expect(store.isEntryVisible('MTB')).toBe(false);
    });
    it('should drop overrides on metric changes and remember the selection per use case', async () => {
        const {
            store,
            api,
            fixture,
            cfg,
        } = setup();
        const toy = cases[2];

        api.getIndexPatient.mockImplementation(async (_id?: string, metric?: string) => metric === toy.view.metric ? toy.view : fixture.view);
        await store.load(api, 'MTB', fixture.view.patientId);
        await store.setParameter('weight.entity', 1);
        await store.setMetric(toy.view.metric);
        expect(api.getIndexPatient).toHaveBeenLastCalledWith(fixture.view.patientId, toy.view.metric);

        const expected = `{"contract":"v0.3","useCase":"MTB","indexPatientId":"${fixture.view.patientId}","metric":"${toy.view.metric}","preset":"${toy.view.defaultPreset}","parameters":{},"minLabel":"${toy.view.request.minLabel}","limit":${cfg.limits.defaultLimit}}`;

        expect(JSON.stringify(api.search.mock.calls.at(-1)![0])).toBe(expected);
        await store.load(api, 'MTB', fixture.view.patientId);
        expect(store.descriptor.value!.id).toBe(toy.view.metric);
        store.reset();
        await store.load(api, 'MTB', fixture.view.patientId);
        expect(store.descriptor.value!.id).toBe(fixture.descriptor.id);
    });
    it('should reject excessive required features, constraint violations and hidden changes', async () => {
        const {
            store,
            api,
            fixture,
            cfg,
        } = setup(1);
        const hidden = {
            ...cfg.metrics[0].parameters[0],
            id: 'internal.option',
            visibility: 'HIDDEN' as const,
        };

        cfg.metrics[0].parameters.push(hidden);

        await store.load(api, 'RD', fixture.view.patientId);

        const features = fixture.view.queryFeatures.filter((f) => f.settable);

        store.profile.value!.featureStates = Object.fromEntries(Array.from({ length: fixture.descriptor.featureStates.maxMust }, (_, i) =>
            [`unknown-${i}`, 'MUST']));

        const before = api.search.mock.calls.length;

        await store.setFeatureState(features[0].id, 'MUST');
        expect(store.message.value).toContain('Merkmale');
        expect(api.search).toHaveBeenCalledTimes(before);
        await store.setFeatureState(features[0].id, 'IGNORE');
        expect(api.search).toHaveBeenCalledTimes(before + 1);

        await store.setParameter(hidden.id, 'changed');
        expect(api.search).toHaveBeenCalledTimes(before + 1);
        await store.setParameter('pools.solved', false);

        const count = api.search.mock.calls.length;

        await store.setParameter('pools.unsolved', false);
        expect(api.search).toHaveBeenCalledTimes(count);
        expect(store.status.value).toBe('draft');
        expect(store.message.value).toContain(fixture.config.filterConstraints[0].text);
    });
    it('should requery every parameter change for an unknown aggregator', async () => {
        const {
            store,
            api,
            fixture,
            cfg,
        } = setup();

        cfg.metrics[0].aggregation.kind = 'SERVER_ONLY';
        await store.load(api, 'MTB', fixture.view.patientId);
        await store.setParameter('weight.entity', 1);
        await store.setParameter('weight.entity', 2);
        expect(api.search).toHaveBeenCalledTimes(3);
    });
    it('should use a custom aggregator for reranking and reject duplicates', async () => {
        const {
            store,
            api,
            fixture,
            cfg,
            registry,
        } = setup();

        cfg.metrics[0].aggregation.kind = 'CUSTOM';

        const custom = {
            kind: 'CUSTOM',
            needsRequery: vi.fn(() => false),
            aggregate: vi.fn((row: { patientId: string }, _profile: EffectiveProfile) => ({
                S: row.patientId === fixture.result.pool!.entries[0].patientId ? 0 : 1,
                C: 1,
                perModality: fixture.descriptor.modalities.map(() => ({ w: 1, contribution: 0 })),
            })),
        };

        registry.aggregators.register(custom);
        expect(() => registry.aggregators.register(custom)).toThrow();
        await store.load(api, 'MTB', fixture.view.patientId);
        await store.setParameter('weight.entity', 1);
        expect(api.search).toHaveBeenCalledTimes(1);
        expect(custom.aggregate).toHaveBeenCalled();
        expect(store.result.value!.results).toEqual(rerank(fixture.result.pool!, store.profile.value!, cfg.metrics[0], custom));
        custom.needsRequery.mockReturnValue(true);
        await store.setParameter('weight.entity', 2);
        expect(api.search).toHaveBeenCalledTimes(2);
    });
    it('should ensure a weight change cannot reuse a pool with pending non-weight changes', async () => {
        const {
            store,
            api,
            fixture,
            registry,
        } = setup();

        await store.load(api, 'MTB', fixture.view.patientId);

        const aggregator = { ...registry.aggregators.get('WEIGHTED_SUM'), needsRequery: () => false };

        vi.spyOn(registry.aggregators, 'get').mockReturnValue(aggregator);

        const deferred = Promise.withResolvers<SearchResult>();

        api.search.mockImplementationOnce(() => deferred.promise);

        const pending = store.setLimit(9);

        await store.setParameter('weight.entity', 1);
        expect(api.search).toHaveBeenCalledTimes(3);
        deferred.resolve(fixture.result);
        await pending;
        expect(store.profile.value!.limit).toBe(9);
    });
    it('should reproduce the contract parameter and preset request bytes', async () => {
        const mtbRequest = (await import('@similarity-fixtures/mtb-search-request.json')).default;
        const rdRequest = (await import('@similarity-fixtures/rd-search-request.json')).default;
        const mtb = setup();

        await mtb.store.load(mtb.api, 'MTB', mtb.fixture.view.patientId);
        await mtb.store.setParameter('molecular.maxRung', 3);
        expect(JSON.stringify(mtb.api.search.mock.calls.at(-1)![0])).toBe(JSON.stringify(mtbRequest));

        const rd = setup(1);

        await rd.store.load(rd.api, 'RD', rd.fixture.view.patientId);
        await rd.store.setPreset('DIAGNOSE_ME');
        expect(JSON.stringify(rd.api.search.mock.calls.at(-1)![0])).toBe(JSON.stringify(rdRequest));
    });
    it('should preserve the limit and replace label ids when switching metrics', async () => {
        const {
            store,
            api,
            fixture,
        } = setup();
        const toy = cases[2];

        api.getIndexPatient.mockImplementation(async (_id?: string, metric?: string) => metric === toy.view.metric ? toy.view : fixture.view);
        await store.load(api, 'MTB', fixture.view.patientId);
        await store.setLimit(17);
        await store.setMetric(toy.view.metric);
        expect(api.search.mock.calls.at(-1)![0]).toMatchObject({
            limit: 17,
            minLabel: toy.view.request.minLabel,
            parameters: {},
        });
    });
    it('should discard old descriptors from overlapping metric view requests', async () => {
        const {
            store,
            api,
            fixture,
        } = setup();
        const toy = cases[2];
        const deferred = Promise.withResolvers<typeof fixture.view>();

        await store.load(api, 'MTB', fixture.view.patientId);
        api.getIndexPatient.mockImplementationOnce(() => deferred.promise);

        const older = store.setMetric(toy.view.metric);

        await store.setMetric(fixture.descriptor.id);
        deferred.resolve(toy.view);
        await older;
        expect(store.descriptor.value!.id).toBe(fixture.descriptor.id);
        expect(api.search).toHaveBeenCalledTimes(2);
    });
    it('should ensure a config response pending across reset cannot refill session caches', async () => {
        const {
            store,
            api,
            fixture,
        } = setup();
        const deferred = Promise.withResolvers<typeof fixture.config>();

        api.getConfig.mockReturnValueOnce(deferred.promise);

        const pending = store.ensureConfig(api, 'MTB');

        store.reset();
        deferred.resolve(fixture.config);
        await pending;
        expect(store.isEntryVisible('MTB')).toBe(false);
        await store.ensureConfig(api, 'MTB');
        expect(api.getConfig).toHaveBeenCalledTimes(2);
    });
    it('should reject incompatible results and replace drafts with the applied server profile', async () => {
        const {
            store,
            api,
            fixture,
        } = setup();

        api.search.mockResolvedValueOnce({ ...fixture.result, contract: 'v9' });
        await store.load(api, 'MTB', fixture.view.patientId);
        expect(store.result.value).toBeNull();
        expect(store.status.value).toBe('error');
        api.search.mockResolvedValueOnce({ ...fixture.result, request: { ...fixture.result.request, limit: 13 } });
        await store.apply();
        expect(store.profile.value!.limit).toBe(13);
        expect(store.applied.value!.limit).toBe(13);
    });
});

describe('SimilarityWorkspaceStore', () => {
    const sample = cases[0];

    it('should refuse more than maxMust with the new message', async () => {
        const { api, cfg } = apiFor(sample);

        cfg.metrics[0].featureStates.maxMust = 0;

        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

        await store.load(api, 'MTB', sample.view.patientId);
        await store.setFeatureState(sample.view.queryFeatures.find((f) => f.settable)!.id, 'MUST');
        expect(store.message.value).toBe('Höchstens 0 Merkmale können „muss übereinstimmen“ sein.');
        expect(api.search).toHaveBeenCalledTimes(1);
        store.reset();
    });
    it('should announce updates for six seconds and clear them on a new action', async () => {
        vi.useFakeTimers();

        const { api } = apiFor(sample);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

        try {
            await store.load(api, 'MTB', sample.view.patientId);
            expect(store.requeryReason.value).toBe('');
            await store.apply();
            expect(store.requeryReason.value).toBe('Ergebnis aktualisiert');
            await vi.advanceTimersByTimeAsync(5999);
            expect(store.requeryReason.value).toBe('Ergebnis aktualisiert');
            await vi.advanceTimersByTimeAsync(1);
            expect(store.requeryReason.value).toBe('');
            await store.apply();
            expect(store.requeryReason.value).toBe('Ergebnis aktualisiert');
            store.reset();
            expect(store.requeryReason.value).toBe('');
        } finally {
            store.reset();
            vi.useRealTimers();
        }
    });
    it('should append changed descriptor label counts after a search', async () => {
        const { api } = apiFor(sample);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

        await store.load(api, 'MTB', sample.view.patientId);

        const label = sample.descriptor.labels[0];
        const old = sample.result.counts.byLabel![label.id];

        api.search.mockResolvedValueOnce({
            ...sample.result,
            counts: {
                ...sample.result.counts,
                byLabel: { ...sample.result.counts.byLabel, [label.id]: old + 1 },
            },
        });
        await store.apply();
        expect(store.requeryReason.value).toContain(` – ${label.text} ${old} → ${old + 1}`);
        expect(store.requeryReason.value).not.toContain(label.symbol);
        store.reset();
    });

    it('should leave the lowest label out of the change notice and format counts for German readers', async () => {
        const { api } = apiFor(sample);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

        await store.load(api, 'MTB', sample.view.patientId);

        const lowest = sample.descriptor.labels.find((l) => l.rank === 0)!;
        const top = sample.descriptor.labels[0];

        api.search.mockResolvedValueOnce({
            ...sample.result,
            counts: {
                ...sample.result.counts,
                byLabel: {
                    ...sample.result.counts.byLabel, 
                    [lowest.id]: 5951, 
                    [top.id]: 1234, 
                },
            },
        });
        await store.apply();
        expect(store.requeryReason.value).toContain(`${top.text} ${sample.result.counts.byLabel![top.id]} → 1.234`);
        expect(store.requeryReason.value).not.toContain(` ${lowest.text} `);
        store.reset();
    });

    it('should start with a requested preset, matched without regard to case, and fall back to the default', async () => {
        const { api } = apiFor(sample);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });
        const other = sample.descriptor.presets.find((p) => p.id !== sample.view.defaultPreset)!;

        await store.load(api, 'MTB', sample.view.patientId, { preset: other.id.toLowerCase() });
        expect(store.profile.value?.preset).toBe(other.id);
        expect(api.search).toHaveBeenCalledTimes(1);
        expect(api.search.mock.calls[0][0].preset).toBe(other.id);

        await store.load(api, 'MTB', sample.view.patientId, { preset: 'gibt-es-nicht' });
        expect(store.profile.value?.preset).toBe(sample.view.defaultPreset);
        store.reset();
    });
});
