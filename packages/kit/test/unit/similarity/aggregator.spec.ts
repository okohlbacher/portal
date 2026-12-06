import { describe, expect, it } from 'vitest';
import { createAggregatorRegistry, rerank, weightedSumAggregator } from '../../../src';
import {
    descriptor,
    pool,
    profile,
    row,
} from './helpers';

describe('createAggregatorRegistry', () => {
    it('should have a weighted sum built-in, reject duplicates, and isolate registrations', () => {
        const one = createAggregatorRegistry();
        const two = createAggregatorRegistry();

        expect(one.get('WEIGHTED_SUM').kind).toBe('WEIGHTED_SUM');
        expect(() => one.register(weightedSumAggregator)).toThrow('already registered');

        const custom = {
            ...weightedSumAggregator,
            kind: 'CUSTOM',
            needsRequery: () => false,
        };

        one.register(custom);
        expect(one.get('CUSTOM')).toBe(custom);
        expect(two.get('CUSTOM').needsRequery(profile(), profile(), { pool: null }, descriptor())).toBe(true);
        expect(one.get('WEIGHTED_SUM')).toBe(weightedSumAggregator);
        expect(Object.isFrozen(one.get('WEIGHTED_SUM'))).toBe(true);
        expect(two.get('WEIGHTED_SUM').kind).toBe('WEIGHTED_SUM');
    });
    it.each(['METRIC_TOTAL', 'UNKNOWN'])('should retain server aggregates for server-only kind %s', (kind) => {
        const aggregator = createAggregatorRegistry().get(kind);
        const candidate = row('P', [.2, .3, null, null, .5]);
        const d = descriptor();
        const p = profile();

        expect(aggregator.aggregate(candidate, p, d)).toEqual({
            S: candidate.S,
            C: candidate.C,
            perModality: candidate.modalities.map(({ w, contribution }) => ({ w, contribution })),
        });
        expect(aggregator.needsRequery(p, p, { pool: pool([candidate]) }, d)).toBe(true);
    });
    it('should update custom aggregator steps and merge descriptor-ordered scores by modality id', () => {
        const registry = createAggregatorRegistry();

        registry.register({ ...weightedSumAggregator, kind: 'CUSTOM' });

        const d = descriptor(['x', 'y', 'z']);
        const prev = profile([1, 1, 1], d);
        const next = profile([2, 3, 0], d);
        const candidate = row('P', [.2, .4, .8], 'HIGH', prev, d);

        candidate.modalities.reverse();
        candidate.modalities[0]!.step = null;

        const ranked = rerank(pool([candidate], d), next, d, registry.get('CUSTOM'));

        expect(ranked[0]!.modalities).toEqual([
            {
                ...candidate.modalities[0]!,
                step: null,
                w: 0,
                contribution: 0,
            },
            {
                ...candidate.modalities[1]!,
                step: 3,
                w: 5,
                contribution: 5 * .4 / 8,
            },
            {
                ...candidate.modalities[2]!,
                step: 2,
                w: 3,
                contribution: 3 * .2 / 8,
            },
        ]);
    });
    it('should use a registered custom aggregator in rerank', () => {
        const registry = createAggregatorRegistry();

        registry.register({
            kind: 'CUSTOM',
            aggregate: (r) => ({
                S: 1 - r.S,
                C: null,
                perModality: r.modalities.map(() => ({ w: null, contribution: null })),
            }),
            needsRequery: () => false,
        });

        const d = descriptor(['x']);
        const p = profile([1], d);
        const ranked = rerank(pool([row('a', [.9], 'HIGH', p, d), row('b', [.1], 'HIGH', p, d)], d), p, d, registry.get('CUSTOM'));

        expect(ranked.map((r) => r.patientId)).toEqual(['b', 'a']);
    });
});
