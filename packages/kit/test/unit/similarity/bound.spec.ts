import { describe, expect, it } from 'vitest';
import {
    compareIds,
    rerank,
    sortKey,
    weightedSumAggregator,
} from '../../../src';
import {
    descriptor,
    pool,
    profile,
    randomGenerator,
    row,
} from './helpers';

describe('weightedSumAggregator.needsRequery', () => {
    it.each([[0], [4], [-1], [.5]])('should re-query invalid weight steps %j with relevant outside candidates', (step) => {
        const d = descriptor(['x']);
        const prev = profile([1], d);
        const next = profile([step], d);
        const union = pool([row('P', [1], 'HIGH', prev, d)], d);

        union.outsideByLabel.HIGH = 1;
        expect(weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)).toBe(true);
    });
    it('should treat a null or missing tau as 1 and re-query at key equality', () => {
        const d = descriptor();

        d.presets[0]!.sortMode = 'SCORE';

        const p = profile([2, 3, 2, 1, 1]);

        p.limit = 1;

        const B = .4923076923076923;
        const candidate = row('P', [B, B, B, B, B], 'HIGH', p, d);
        const union = pool([candidate]);

        union.aggregation = {
            scoreListSize: 1,
            lists: d.modalities.map(({ id }, i) => ({
                modality: id,
                size: i === 3 ? null : 1,
                tau: [.7, .2, .5, null, .8][i],
                tieOverflow: i === 3 ? null : 0,
            })),
        };
        union.outsideByLabel.LOW = 1;
        expect(weightedSumAggregator.bound!(union, p, d)).toBe(B);
        expect(weightedSumAggregator.needsRequery(p, p, { pool: union }, d)).toBe(true);
        union.entries = [row('P', [B + 1e-8, B + 1e-8, B + 1e-8, B + 1e-8, B + 1e-8], 'HIGH', p, d)];
        expect(weightedSumAggregator.needsRequery(p, p, { pool: union }, d)).toBe(false);
        union.entries = [];
        expect(weightedSumAggregator.needsRequery(p, p, { pool: union }, d)).toBe(true);
    });
    it('should check LABEL ranks, relevance, short lists, null pools, blocking booleans and descriptor overflow size', () => {
        const d = descriptor(['x']);
        const p = profile([1], d);

        p.minLabel = 'LOW';
        p.limit = 1;

        const union = pool([row('P', [1], 'LOW', p, d)], d);

        union.outsideByLabel.HIGH = 1;

        const check = () => weightedSumAggregator.needsRequery(p, p, { pool: union }, d);

        expect(check()).toBe(true);
        union.entries[0]!.label = 'HIGH';
        expect(check()).toBe(false);
        union.entries = [row('P', [0], 'HIGH', p, d)];
        expect(check()).toBe(true);
        union.entries = [];
        union.outsideByLabel.HIGH = 0;
        union.outsideByLabel.NONE = 1;
        expect(check()).toBe(false);
        p.minLabel = 'NONE';
        expect(check()).toBe(true);
        union.outsideByLabel.NONE = 0;
        union.aggregation = {
            scoreListSize: 0,
            lists: [{
                modality: 'x',
                size: 0,
                tau: .1,
                tieOverflow: 200,
            }],
        };
        expect(check()).toBe(false);
        union.aggregation = {
            scoreListSize: 0,
            lists: [{
                modality: 'x',
                size: 0,
                tau: .1,
                tieOverflow: 201,
            }],
        };
        expect(check()).toBe(true);
        d.aggregation.poolListSize = 201;
        expect(check()).toBe(false);
        p.parameters.blocking = true;
        expect(check()).toBe(true);
        expect(weightedSumAggregator.needsRequery(p, p, { pool: null }, d)).toBe(true);
    });
    it('should bound outside candidates only: an exhausted pool can contain a perfect match', () => {
        const d = descriptor();
        const p = profile();
        const union = pool([row('perfect', [1, 1, 1, 1, 1])]);

        expect(weightedSumAggregator.bound!(union, p, d)).toBe(0);
        expect(union.entries[0]!.S).toBe(1);
    });
    it('should bound outside scores and preserve safe rankings for random union pools', () => {
        const random = randomGenerator(913);

        for (const _trial of Array.from({ length: 100 })) {
            const d = descriptor(['a', 'b', 'c', 'd']);

            d.aggregation.poolListSize = 5;

            const steps = [1, Math.floor(random() * 4), Math.floor(random() * 4), Math.floor(random() * 4)];
            const prev = profile(steps, d);
            const universe = Array.from({ length: 60 }, (_, i) => row(
                String(i),
                d.modalities.map(() => random() < .2 ? null : random()),
                d.labels[i % 4]!.id,
                prev,
                d,
            ));
            const compareScore = (a: typeof universe[number], b: typeof universe[number]) =>
                sortKey(b.S) - sortKey(a.S) || compareIds(a.patientId, b.patientId);
            const selected = new Map([...universe].sort(compareScore).slice(0, 5).map((r) => [r.patientId, r]));
            const lists = d.modalities.map(({ id }, i) => {
                if (!steps[i]) {
                    return {
                        modality: id,
                        size: null,
                        tau: null,
                        tieOverflow: null,
                    };
                }

                const ordered = universe.filter((r) => r.modalities[i]!.assessable).sort((a, b) =>
                    sortKey(b.modalities[i]!.g!) - sortKey(a.modalities[i]!.g!) || compareIds(a.patientId, b.patientId));
                const top = ordered.slice(0, 5);

                top.forEach((r) => selected.set(r.patientId, r));

                const tau = ordered.length > 5 ? top[4]!.modalities[i]!.g! : 0;

                return {
                    modality: id,
                    size: top.length,
                    tau,
                    tieOverflow: ordered.slice(5).filter((r) => sortKey(r.modalities[i]!.g!) === sortKey(tau)).length,
                };
            });
            const union = pool(selected.values().toArray(), d);
            const outside = universe.filter((r) => !selected.has(r.patientId));

            for (const candidate of outside) {
                union.outsideByLabel[candidate.label]! += 1;
            }

            union.aggregation = { scoreListSize: 5, lists };

            const next = profile([1, ...Array.from({ length: 3 }, () => Math.floor(random() * 4))], d);

            next.limit = 3;

            const B = weightedSumAggregator.bound!(union, next, d);

            for (const candidate of outside) {
                expect(weightedSumAggregator.aggregate(candidate, next, d).S!).toBeLessThanOrEqual(B + 1e-12);
            }

            for (const mode of ['LABEL', 'SCORE'] as const) {
                d.presets[0]!.sortMode = mode;

                const local = rerank(union, next, d, weightedSumAggregator);

                if (!weightedSumAggregator.needsRequery(prev, next, { pool: union }, d)) {
                    expect(local).toEqual(rerank(pool(universe, d), next, d, weightedSumAggregator));
                }

                // No outside candidates always makes the pool preview safe.
                const fullPool = pool(universe, d);

                expect(weightedSumAggregator.needsRequery(prev, next, { pool: fullPool }, d)).toBe(false);

                const reversed = rerank(pool([...universe].reverse(), d), next, d, weightedSumAggregator);

                expect(rerank(fullPool, next, d, weightedSumAggregator)).toEqual(reversed);
            }
        }
    });
});
