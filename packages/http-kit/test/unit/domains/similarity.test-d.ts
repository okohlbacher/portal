import { describe, expectTypeOf, it } from 'vitest';
import type {
    buildSearchRequest,
    effectiveProfile,
    rerank,
    weightedSumAggregator,
} from '@dnpm-dip/kit';
import { createSimilaritySchemas } from '../../../src';
import { mtbSimilarityOverviewSchema, mtbSimilaritySummarySchema } from '../../../../mtb/src/runtime/domains/similarity/schemas';
import type {
    IndexPatientView,
    MetricDescriptor,
    SearchRequest,
    SearchResult,
    SimilarityConfig,
} from '../../../src';

describe('createSimilaritySchemas', () => {
    it('should accept transport types at kit boundaries and return an API-compatible request', () => {
        expectTypeOf<SearchResult['pool']>().exclude<null>().toExtend<Parameters<typeof rerank>[0]>();
        expectTypeOf<SearchResult['request']>().toExtend<Parameters<typeof weightedSumAggregator.aggregate>[1]>();
        expectTypeOf<MetricDescriptor>().toExtend<Parameters<typeof weightedSumAggregator.aggregate>[2]>();
        expectTypeOf<MetricDescriptor>().toExtend<Parameters<typeof effectiveProfile>[0]>();
        expectTypeOf<IndexPatientView['presetFeatureStates']>().toExtend<Parameters<typeof effectiveProfile>[3]>();
        expectTypeOf<SimilarityConfig['filters']>().toExtend<Parameters<typeof effectiveProfile>[4]>();
        expectTypeOf<SearchResult>().toExtend<Parameters<typeof weightedSumAggregator.needsRequery>[2]>();
        expectTypeOf<ReturnType<typeof buildSearchRequest>>().toExtend<SearchRequest>();

        const _set = createSimilaritySchemas({
            summary: mtbSimilaritySummarySchema,
            overview: mtbSimilarityOverviewSchema,
        });
        type TypedResult = ReturnType<typeof _set.searchResult.parse>;
        expectTypeOf<TypedResult['results'][number]['summary']['ageBand']>().toEqualTypeOf<null>();
        expectTypeOf<TypedResult['overview']>().exclude<null>().toHaveProperty('hits');
    });
});
