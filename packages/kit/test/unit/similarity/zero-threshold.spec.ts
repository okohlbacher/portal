import { describe, expect, it } from 'vitest';
import { rerank, weightedSumAggregator } from '../../../src';
import {
    descriptor,
    pool,
    profile,
    row,
} from './helpers';

describe('weightedSumAggregator.needsRequery', () => {
    it('should rerank locally with an overflowing zero threshold', () => {
        const d = descriptor();
        const prev = profile();
        const next = profile([1, 2, 3, 0, 2]);
        const entries = [
            row('MTB-P1', [.7, .4, 1, null, .9199999999999999], 'HIGH', prev, d),
            row('MTB-P8', [.7, null, null, null, .64], 'LOW', prev, d),
        ];
        const union = pool(entries);

        union.aggregation = {
            scoreListSize: 2,
            lists: d.modalities.map(({ id }, i) => ({
                modality: id,
                size: [2, 1, 1, null, 2][i],
                tau: i === 3 ? null : 0,
                tieOverflow: [299, 0, 0, null, 0][i],
            })),
        };

        expect(weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)).toBe(false);

        const local = rerank(union, next, d, weightedSumAggregator);

        expect(local.map(({ patientId }) => patientId)).toEqual(['MTB-P1', 'MTB-P8']);
        expect(local.map(({ S }) => S)).toEqual([
            (.7 + 3 * .4 + 5 + 3 * .9199999999999999) / 12,
            (.7 + 3 * .64) / 12,
        ]);
    });
    it.each(['LABEL', 'SCORE'] as const)('should match a full server ordering in %s mode with relevant outside candidates', (mode) => {
        const d = descriptor(['x', 'y']);

        d.aggregation.poolListSize = 3;
        d.presets[0]!.sortMode = mode;

        const prev = { ...profile([3, 1], d), limit: 3 };
        const next = { ...profile([1, 3], d), limit: 3 };
        const universe = [
            row('a', [1, 0], 'HIGH', prev, d),
            row('b', [0, .9], 'HIGH', prev, d),
            row('c', [0, .8], 'HIGH', prev, d),
            row('d', [0, .1], 'HIGH', prev, d),
            ...Array.from({ length: 6 }, (_, i) => row(`outside-${i}`, [0, .05], 'HIGH', prev, d)),
        ];
        const union = pool(universe.slice(0, 4), d);

        union.outsideByLabel.HIGH = 6;
        union.aggregation = {
            scoreListSize: 3,
            lists: [
                {
                    modality: 'x',
                    size: 3,
                    tau: 0,
                    tieOverflow: 7,
                },
                {
                    modality: 'y',
                    size: 3,
                    tau: .1,
                    tieOverflow: 0,
                },
            ],
        };

        expect(rerank(union, prev, d, weightedSumAggregator).map(({ patientId }) => patientId)).toEqual(['a', 'b', 'c']);
        expect(weightedSumAggregator.bound!(union, next, d)).toBe(5 * .1 / 6);
        expect(weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)).toBe(false);

        const local = rerank(union, next, d, weightedSumAggregator);
        const serverOrder = [...universe].sort((a, b) => {
            const score = (candidate: typeof a) =>
                (candidate.modalities[0]!.g! + 5 * candidate.modalities[1]!.g!) / 6;

            return score(b) - score(a);
        }).slice(0, next.limit).map(({ patientId }) => patientId);

        expect(local.map(({ patientId }) => patientId)).toEqual(['b', 'c', 'a']);
        expect(local.map(({ patientId }) => patientId)).toEqual(serverOrder);
        expect(local).toEqual(rerank(pool(universe, d), next, d, weightedSumAggregator));

        next.limit = 4;
        expect(weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)).toBe(true);
        next.limit = 5;
        expect(weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)).toBe(true);
    });
    it.each([Number.MIN_VALUE, .1, 1, null])('should re-query excessive ties with tau %s', (tau) => {
        const d = descriptor(['x']);
        const prev = profile([1], d);
        const next = profile([2], d);
        const union = pool([row('a', [1], 'HIGH', prev, d)], d);

        union.aggregation = {
            scoreListSize: 1,
            lists: [{
                modality: 'x',
                size: 1,
                tau,
                tieOverflow: 299,
            }],
        };

        expect(weightedSumAggregator.bound!(union, next, d)).toBe(3 * (tau ?? 1) / 3);
        expect(weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)).toBe(true);
    });
});
