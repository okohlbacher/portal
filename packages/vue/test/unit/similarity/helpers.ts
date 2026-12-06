import type {
    ExplanationRequest,
    ISimilarityAPI,
    SearchRequest,
    SearchResult,
} from '@dnpm-dip/http-kit';
import { similaritySchemas } from '@dnpm-dip/http-kit';
import { effectiveProfile } from '@dnpm-dip/kit';
import { VCDropdownMenuContent, VCModalContent } from '@vuecs/overlays';
import { config } from '@vue/test-utils';
import { vi } from 'vitest';
import { createFakeClient } from '@dnpm-dip/http-kit/testing';
import mtbConfig from '@similarity-fixtures/mtb-config.json';
import mtbView from '@similarity-fixtures/mtb-index-patient.json';
import mtbResult from '@similarity-fixtures/mtb-search-result.json';
import rdConfig from '@similarity-fixtures/rd-config.json';
import rdView from '@similarity-fixtures/rd-index-patient.json';
import rdResult from '@similarity-fixtures/rd-search-result.json';
import toyResult from '@similarity-fixtures/mtb-search-result-toy.json';
import total from '@similarity-fixtures/unseen-total.json';
import empty from '@similarity-fixtures/unseen-empty.json';

import mtbExplanation from '@similarity-fixtures/mtb-explanation-result.json';
import rdExplanation from '@similarity-fixtures/rd-explanation-result.json';
import totalExplanation from '@similarity-fixtures/unseen-total-explanation.json';
import emptyExplained from '@similarity-fixtures/unseen-empty-explanation.json';

config.global.stubs = {
    ...config.global.stubs,
    VCDropdownMenuContent: {
        ...VCDropdownMenuContent,
        props: { ...VCDropdownMenuContent.props, inline: { type: Boolean, default: true } },
    },
    VCModalContent: {
        ...VCModalContent,
        props: { ...VCModalContent.props, inline: { type: Boolean, default: true } },
    },
};

const toyView = {
    ...mtbView,
    metric: toyResult.metric,
    resources: toyResult.resources,
    defaultPreset: toyResult.request.preset,
    request: toyResult.request,
    queryFeatures: toyResult.queryFeatures,
    queryAssessable: toyResult.queryAssessable,
    presetFeatureStates: {},
    labelLegend: toyResult.labelLegend,
};
export const cases = [
    {
        name: 'MTB',
        config: mtbConfig,
        view: mtbView,
        result: mtbResult,
        explained: mtbExplanation,
    },
    {
        name: 'RD',
        config: rdConfig,
        view: rdView,
        result: rdResult,
        explained: rdExplanation,
    },
    {
        name: 'toy',
        config: { ...mtbConfig, defaultMetric: toyResult.metric },
        view: toyView,
        result: toyResult,
        explained: {
            ...mtbExplanation,
            metric: toyResult.metric,
            request: toyResult.request,
            row: {
                ...mtbExplanation.row,
                ...toyResult.results[0],
                explanation: mtbExplanation.row.explanation,
                modalities: toyResult.results[0].modalities.map((m) => ({
                    ...m,
                    order: 0,
                    explanation: {
                        matches: [],
                        facts: [],
                        notes: [],
                        extra: null,
                    },
                })),
            },
        },
    },
    {
        name: 'unseen-total',
        ...total,
        explained: totalExplanation,
    },
    {
        name: 'unseen-empty',
        ...empty,
        explained: emptyExplained,
    },
].map((c) => {
    const config = similaritySchemas.config.parse(c.config);
    const view = similaritySchemas.indexPatientView.parse(c.view);

    return {
        name: c.name,
        config,
        view,
        result: similaritySchemas.searchResult.parse(c.result),
        explained: similaritySchemas.explanationResult.parse(c.explained),
        descriptor: config.metrics.find((m) => m.id === view.metric)!,
    };
});
export type Fixture = typeof cases[number];
export function apiFor(fixture: Fixture) {
    const cfg = structuredClone(fixture.config);
    const view = structuredClone(fixture.view);
    const result = structuredClone(fixture.result);
    const api = {
        explain: vi.fn(async (request: ExplanationRequest) => ({
            ...structuredClone(fixture.explained),
            request: { ...structuredClone(result.request), parameters: { ...result.request.parameters, ...request.rerank } },
            row: {
                ...structuredClone(fixture.explained.row),
                patientId: request.patientId,
                rank: result.results.find((r) => r.patientId === request.patientId)?.rank ?? 1,
                label: result.results.find((r) => r.patientId === request.patientId)?.label ?? fixture.explained.row.label,
            },
        })),
        getConfig: vi.fn(async () => cfg),
        getIndexPatient: vi.fn(async () => view),
        search: vi.fn(async (request: SearchRequest): Promise<SearchResult> => {
            const descriptor = cfg.metrics.find((m) => m.id === request.metric)!;
            const profile = effectiveProfile(descriptor, request.preset!, {
                parameters: request.parameters,
                featureStates: request.featureStates ?? undefined,
                minLabel: request.minLabel ?? undefined,
                limit: request.limit!,
            }, view.presetFeatureStates, cfg.filters);

            return { ...structuredClone(result), request: profile as SearchResult['request'] };
        }),
    } satisfies ISimilarityAPI;

    return {
        api,
        cfg,
        view,
        result,
    };
}

export function comparisonFor(fixture: Fixture, row = fixture.explained.row) {
    return {
        row: fixture.result.results[0],
        request: {
            contract: fixture.config.contract,
            useCase: fixture.config.useCase,
            indexPatientId: fixture.view.patientId,
            parameters: {},
            rerank: {},
            patientId: row.patientId,
        },
        ranked: fixture.result.request,
        status: 'ready' as const,
        explained: row,
        message: '',
    };
}

export function fixtureClient() {
    return createFakeClient({
        handlers: {
            'POST /mtb/similarity/explanations': () => mtbExplanation,
            'POST /rd/similarity/explanations': () => rdExplanation,
        },
    });
}
