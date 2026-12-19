import { z } from 'zod';
import { mtbSimilarityOverviewSchema, mtbSimilaritySummarySchema } from '../../../../mtb/src/runtime/domains/similarity/schemas';
import type { MtbSimilarityOverview, MtbSimilaritySummary } from '../../../../mtb/src/runtime/domains/similarity/types';
import { rdSimilarityOverviewSchema, rdSimilaritySummarySchema } from '../../../../rd/src/runtime/domains/similarity/schemas';
import { toCompactRow } from '../../utils/similarity';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import {
    buildSearchRequest,
    effectiveProfile,
    rerank,
    weightedSumAggregator,
} from '@dnpm-dip/kit';
import { SimilarityAPI, createSimilaritySchemas, similaritySchemas } from '../../../src';
import type {
    SearchRequest,
    SearchResult,
} from '../../../src';
import { createFakeClient, fakeResponse } from '../../../src/testing';

const directory = fileURLToPath(new URL('../../fixtures/similarity/', import.meta.url));
function read(name: string) {
    return JSON.parse(readFileSync(join(directory, name), 'utf8'));
}
function schemas(uc: string) {
    return uc === 'RD' ? createSimilaritySchemas({
        summary: rdSimilaritySummarySchema,
        overview: rdSimilarityOverviewSchema,
    }) :
        createSimilaritySchemas({
            summary: mtbSimilaritySummarySchema,
            overview: mtbSimilarityOverviewSchema,
        });
}
const mtbSchemas = schemas('MTB');
const rdSchemas = schemas('RD');
const genericSchemas = createSimilaritySchemas();
const bundleSchema = z.object({
    config: genericSchemas.config,
    view: genericSchemas.indexPatientView,
    result: genericSchemas.searchResult,
});
const fixtureSchemas: Record<string, z.ZodType> = {
    'mtb-config.json': mtbSchemas.config,
    'rd-config.json': rdSchemas.config,
    'mtb-index-patient.json': mtbSchemas.indexPatientView,
    'rd-index-patient.json': rdSchemas.indexPatientView,
    'mtb-search-request.json': mtbSchemas.searchRequest,
    'rd-search-request.json': rdSchemas.searchRequest,
    'mtb-search-result.json': mtbSchemas.searchResult,
    'rd-search-result.json': rdSchemas.searchResult,
    'mtb-search-result-toy.json': mtbSchemas.searchResult,
    'mtb-explanation-request.json': mtbSchemas.explanationRequest,
    'rd-explanation-request.json': rdSchemas.explanationRequest,
    'mtb-explanation-result.json': mtbSchemas.explanationResult,
    'rd-explanation-result.json': rdSchemas.explanationResult,
    'unseen-total.json': bundleSchema,
    'unseen-empty.json': bundleSchema,
    'unseen-total-explanation.json': genericSchemas.explanationResult,
    'unseen-empty-explanation.json': genericSchemas.explanationResult,
};

describe('createSimilaritySchemas', () => {
    for (const [name, kind] of Object.entries(fixtureSchemas)) {
        it(`should round-trip ${name}`, () => {
            const json = read(name);
            const parsed = kind.parse(json);

            expect(parsed).toEqual(json);
        });
    }

    it.each(['mtb', 'rd', 'unseen-total', 'unseen-empty'])('should project the %s explained row to the visible compact row exactly', (name) => {
        const explanation = read(name.startsWith('unseen') ? `${name}-explanation.json` : `${name}-explanation-result.json`);
        const search = read(name.startsWith('unseen') ? `${name}.json` : `${name}-search-result.json`);
        const result = search.result ?? search;
        const rerankValues = name.startsWith('unseen') ? {} : read(`${name}-explanation-request.json`).rerank;
        const ranked = { ...result.request, parameters: { ...result.request.parameters, ...rerankValues } };

        expect(explanation.request).toEqual(ranked);
        expect(Object.keys(explanation.request)).toEqual(Object.keys(ranked));
        expect(Object.keys(explanation.request.parameters)).toEqual(Object.keys(ranked.parameters));

        let rows = result.results;

        if (name === 'mtb') {
            const descriptor = read('mtb-config.json').metrics.find((metric: { id: string }) => metric.id === result.metric)!;

            rows = rerank(result.pool, ranked, descriptor, weightedSumAggregator);
        }

        expect(toCompactRow(explanation.row)).toEqual(rows.find((row: { patientId: string }) => row.patientId === explanation.row.patientId));
    });
    it('should reject full search rows carrying explanations', () => {
        const result = read('mtb-search-result.json');

        result.contract = 'v0.2';
        result.results[0] = read('mtb-explanation-result.json').row;
        expect(() => schemas('MTB').searchResult.parse(result)).toThrow();
    });
    it.each(['mtb', 'rd'])('should accept %s wire models directly in all kit entry points', (uc) => {
        const json = read(`${uc}-search-result.json`);
        const result = schemas(json.useCase).searchResult.parse(json);
        const config = similaritySchemas.config.parse(read(`${uc}-config.json`));
        const descriptor = config.metrics.find(({ id }) => id === result.metric)!;
        const p: Parameters<typeof rerank>[0] = result.pool!;
        const profile: Parameters<typeof weightedSumAggregator.aggregate>[1] = result.request;
        const d: Parameters<typeof effectiveProfile>[0] = descriptor;
        const { filters } = config;
        const states: Parameters<typeof effectiveProfile>[3] = similaritySchemas.indexPatientView.parse(read(`${uc}-index-patient.json`)).presetFeatureStates;

        expect(effectiveProfile(d, profile.preset, profile, states, filters)).toEqual(profile);

        const ranked = rerank(p, profile, d, weightedSumAggregator);

        expect(ranked.map((r) => r.patientId)).toEqual(result.results.map((r) => r.patientId));

        for (const row of ranked) {
            const wire = result.results.find((r) => r.patientId === row.patientId)!;

            expect(row.S).toBe(wire.S);
            expect(row.C).toBe(wire.C);
            expect(row.modalities).toEqual(wire.modalities);
        }

        expectTypeOf(result).toExtend<SearchResult>();

        const request: Parameters<typeof buildSearchRequest>[0] = {
            useCase: result.useCase,
            indexPatientId: result.indexPatientId,
            descriptor,
            profile,
            filters,
            queryFeatures: result.queryFeatures,
        };

        expect(buildSearchRequest(request).metric).toBe(result.metric);
    });
    it.each(['mtb', 'rd'])('should reproduce the %s contract request form byte for byte', (uc) => {
        const request = read(`${uc}-search-request.json`);
        const config = similaritySchemas.config.parse(read(`${uc}-config.json`));
        const view = similaritySchemas.indexPatientView.parse(read(`${uc}-index-patient.json`));
        const descriptor = config.metrics.find(({ id }) => id === request.metric)!;
        const profile = effectiveProfile(descriptor, request.preset, request, view.presetFeatureStates, config.filters);
        const actual = buildSearchRequest({
            useCase: request.useCase,
            indexPatientId: request.indexPatientId,
            descriptor,
            profile,
            filters: config.filters,
            queryFeatures: view.queryFeatures,
            afterPresetChange: uc === 'rd',
        });

        expect(JSON.stringify(actual)).toBe(JSON.stringify(request));
    });
    it('should strip unknown fields and keep arbitrary extra objects', () => {
        const json = read('mtb-explanation-result.json');

        json.row.modalities[0].explanation.extra = { future: { anything: true } };
        expect(schemas('MTB').explanationResult.parse(json).row.modalities[0]!.explanation.extra).toEqual({ future: { anything: true } });
        json.row.modalities[0].explanation.unknown = true;
        json.row.summary.sex.unknown = true;
        json.unknown = true;

        const parsed = schemas('MTB').explanationResult.parse(json);

        expect(parsed).not.toHaveProperty('unknown');
        expect(parsed.row!.summary.sex).not.toHaveProperty('unknown');
        expect(parsed.row!.modalities[0]!.explanation).not.toHaveProperty('unknown');
    });
    it('should require nullable fields, accept unbounded scores and free contract strings', () => {
        const json = read('mtb-search-result.json');

        json.contract = 'v9';
        json.results[0].S = 1.1;
        expect(similaritySchemas.searchResult.parse(json).contract).toBe('v9');
        delete json.results[0].C;
        expect(() => similaritySchemas.searchResult.parse(json)).toThrow();

        const missingSummary = read('mtb-search-result.json');

        delete missingSummary.results[0].summary.genes;
        expect(() => schemas('MTB').searchResult.parse(missingSummary)).toThrow();
        expect(similaritySchemas.searchRequest.parse({
            ...read('rd-search-request.json'),
            metric: null,
            featureStates: null,
        }).metric).toBeNull();
    });
    it('should read unknown parameter/aggregation kinds and reject wrong closed enums and JSON types', () => {
        const config = read('mtb-config.json');

        config.metrics[0].aggregation.kind = 'FUTURE';
        config.metrics[0].parameters[0].kind = 'SLIDER_2D';
        expect(schemas('MTB').config.parse(config).metrics[0]!.aggregation.kind).toBe('FUTURE');
        config.metrics[0].parameters[0].visibility = 'FUTURE';
        expect(() => schemas('MTB').config.parse(config)).toThrow();
        expect(() => similaritySchemas.searchRequest.parse({ ...read('mtb-search-request.json'), useCase: 'mtb' })).toThrow();

        const json = read('mtb-search-result.json');

        json.warnings = [{
            code: 123,
            text: 'Warnung',
            items: [],
        }];
        expect(() => similaritySchemas.searchResult.parse(json)).toThrow();
        json.warnings = [];
        json.results[0].modalities[0].rowItems.matches.push({
            display: null,
            relation: null,
            tone: 'FUTURE',
        });
        expect(() => similaritySchemas.searchResult.parse(json)).toThrow();
    });
    it('should require JSON value fields and keep arbitrary aggregation payloads', () => {
        const config = read('mtb-config.json');

        delete config.metrics[0].parameters[0].default;
        expect(() => schemas('MTB').config.parse(config)).toThrow();

        const result = read('mtb-search-result.json');

        result.pool.aggregation = { future: { retained: [1, true, null] } };
        expect(schemas('MTB').searchResult.parse(result).pool!.aggregation).toEqual(result.pool.aggregation);
    });
    it('should keep summary/overview generics in inferred and named types', () => {
        const set = createSimilaritySchemas({ summary: mtbSimilaritySummarySchema, overview: mtbSimilarityOverviewSchema });
        const result = set.searchResult.parse(read('mtb-search-result.json'));

        expectTypeOf(result).toExtend<SearchResult<MtbSimilaritySummary, MtbSimilarityOverview>>();
        expectTypeOf(result.results[0]!.summary.ageBand).toEqualTypeOf<null>();
    });
});

describe('SimilarityAPI', () => {
    it.each(['mtb', 'rd'])('should pass %s paths, methods, responses and request bodies through', async (uc) => {
        const config = read(`${uc}-config.json`);
        const index = read(`${uc}-index-patient.json`);
        const result = read(`${uc}-search-result.json`);
        const request: SearchRequest = similaritySchemas.searchRequest.parse(read(`${uc}-search-request.json`));
        const client = createFakeClient({
            baseURL: 'http://fake.test/api/',
            handlers: {
                [`GET /api/${uc}/similarity/config`]: () => config,
                [`GET /api/${uc}/similarity/patients/:id`]: () => index,
                [`POST /api/${uc}/similarity/searches`]: () => result,
            },
        });
        const api = new SimilarityAPI({ client, useCase: uc });

        expect(await api.getConfig()).toEqual(config);
        expect(await api.getIndexPatient('patient/1 ?')).toEqual(index);

        const before = JSON.stringify(request);

        expect(await api.search(request)).toEqual(result);
        expect(JSON.stringify(request)).toBe(before);
        expect(client.requests.map((r) => [r.method, new URL(r.url).pathname])).toEqual([
            ['GET', `/api/${uc}/similarity/config`],
            ['GET', `/api/${uc}/similarity/patients/patient%2F1%20%3F`],
            ['POST', `/api/${uc}/similarity/searches`],
        ]);
        expect(client.requests[2]?.body).toEqual(request);
        expect(new URL(client.requests[1]!.url).search).toBe('');
        await api.getIndexPatient('patient/1 ?', 'metric /?');
        expect(new URL(client.requests[3]!.url).search).toBe('?metric=metric%20%2F%3F');
        await api.getIndexPatient('id', '');
        expect(new URL(client.requests[4]!.url).searchParams.has('metric')).toBe(false);
    });

    it.each(['mtb', 'rd'])('should post %s explanations with the exact body', async (uc) => {
        const request = similaritySchemas.explanationRequest.parse(read(`${uc}-explanation-request.json`));
        const result = read(`${uc}-explanation-result.json`);
        const before = JSON.stringify(request);
        const client = createFakeClient({ handlers: { [`POST /${uc}/similarity/explanations`]: () => result } });
        const api = new SimilarityAPI({ client, useCase: uc });

        expect(await api.explain(request)).toEqual(result);
        expect(client.requests[0]?.method).toBe('POST');
        expect(new URL(client.requests[0]!.url).pathname).toBe(`/${uc}/similarity/explanations`);
        expect(`${JSON.stringify(client.requests[0]?.body, null, 2)}\n`).toBe(readFileSync(join(directory, `${uc}-explanation-request.json`), 'utf8'));
        expect(JSON.stringify(request)).toBe(before);
    });

    it.each([400, 403, 404, 409, 503])('should preserve HTTP error status %s on every operation', async (status) => {
        const client = createFakeClient({ handlers: { '*': () => fakeResponse(status, { issues: [{ details: 'Unavailable' }] }) } });
        const api = new SimilarityAPI({ client, useCase: 'mtb' });

        await expect(api.explain(similaritySchemas.explanationRequest.parse(read('mtb-explanation-request.json')))).rejects.toMatchObject({ status });
        await expect(api.getConfig()).rejects.toMatchObject({ status });
        await expect(api.getIndexPatient('missing')).rejects.toMatchObject({ status });
        await expect(api.search(similaritySchemas.searchRequest.parse(read('mtb-search-request.json')))).rejects.toMatchObject({ status });
    });
});
