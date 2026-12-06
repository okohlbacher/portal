import { describe, expect, it } from 'vitest';
import {
    compareIds,
    createAggregatorRegistry,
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

const vectors: [string, number[], (number | null)[], number, number][] = [
    ['M1', [2, 3, 2, 0, 1], [.7, .4, 1, null, .92], .668333, 1],
    ['M2', [2, 3, 2, 0, 1], [0, .35 / 2.825, .5, null, .34], .204956, 1],
    ['M3', [2, 3, 1, 0, 1], [.7, .5, 1, null, .88], .648, 1],
    ['M4', [0, 3, 3, 0, 1], [.4, 1, 1, null, .2], .927273, 1],
    ['M5', [2, 2, 1, 3, 1], [.7, 1.35 / 2.825, 0, 2 / 3, .84], .592843, 1],
    ['M6', [2, 2, 2, 2, 1], [1, 0, 1, 0, .94], .533846, 1],
    ['M7', [2, 3, 2, 0, 1], [.7, 1.3 / 3.85, null, null, .92], .392359, .75],
    ['M8', [2, 3, 2, 0, 1], [.7, null, null, null, .64], .228333, .333333],
    ['M9', [2, 3, 1, 0, 1], [1, .6 / 2.7, 0, null, .92], .503111, 1],
    ['M10', [2, 3, 1, 0, 1], [0, 0, 0, null, .06], .006, 1],
    ['R1', [0, 3, 2, 1], [null, 1, 1, 1], 1, 1],
    ['R2', [0, 3, 2, 1], [null, .518519, .7, .25], .549177, 1],
    ['R3', [0, 3, 2, 1], [null, 0, null, .5], .055556, .666667],
    ['R4', [0, 2, 3, 1], [null, .777778, .7, .5], .703704, 1],
    ['R5', [0, 3, 2, 1], [null, .912707, .3, .5], .662615, 1],
    ['R6', [0, 2, 3, 1], [null, .901961, .3, .75], .550654, 1],
    ['R7', [0, 3, 2, 1], [null, 1, 1, .5], .944444, 1],
    ['R8', [3, 2, 1, 1], [1, .823846, .7, .25], .842154, 1],
    ['R9', [0, 2, 3, 1], [null, null, .7, .5], .444444, .666667],
];

describe('weightedSumAggregator.aggregate', () => {
    it.each(vectors)('should calculate the expected score and coverage', (id, steps, values, S, C) => {
        const d = descriptor(id.startsWith('R') ? ['diagnosis', 'phenotype', 'genotype', 'clinical'] : undefined);
        const p = profile(steps, d);
        const candidate = row('P', values, 'HIGH', p, d);

        expect(Math.abs(candidate.S - S)).toBeLessThan(1e-6);
        expect(Math.abs(candidate.C! - C)).toBeLessThan(1e-6);
        expect(rerank(pool([candidate], d), p, d, weightedSumAggregator)[0]).toMatchObject({ S: candidate.S, C: candidate.C });
    });
    it('should use descriptor modality order and custom step weights with one division', () => {
        const d = descriptor(['z', 'a', 'middle']);

        d.aggregation.stepWeights = [0, 2, 7];

        const p = profile([2, 1, 2], d);
        const candidate = row('P', [.7, .23, .91], 'HIGH', p, d);
        const scores = weightedSumAggregator.aggregate(candidate, p, d);

        expect(scores.S).toBe((7 * .7 + 2 * .23 + 7 * .91) / 16);
        expect(scores.C).toBe(1);
        expect(scores.perModality).toEqual([
            { w: 7, contribution: 7 * .7 / 16 },
            { w: 2, contribution: 2 * .23 / 16 },
            { w: 7, contribution: 7 * .91 / 16 },
        ]);
        p.parameters = Object.fromEntries(Object.entries(p.parameters).reverse());
        expect(weightedSumAggregator.aggregate(candidate, p, d)).toEqual(scores);
    });
    it('should use assessability for coverage and zero contribution for missing evidence', () => {
        const d = descriptor(['x']);
        const p = profile([1], d);
        const candidate = row('P', [null], 'HIGH', p, d);

        candidate.modalities[0]!.assessable = true;
        expect(weightedSumAggregator.aggregate(candidate, p, d)).toEqual({
            S: 0,
            C: 1,
            perModality: [{ w: 1, contribution: 0 }],
        });
    });
    it('should aggregate evidence g independently of display score s', () => {
        const d = descriptor(['x', 'y']);
        const p = profile([1, 2], d);
        const candidate = row('P', [.9, .8], 'HIGH', p, d);

        candidate.modalities[0]!.g = .2;
        candidate.modalities[1]!.g = .4;
        expect(weightedSumAggregator.aggregate(candidate, p, d)).toEqual({
            S: (.2 + 3 * .4) / 4,
            C: 1,
            perModality: [{ w: 1, contribution: .2 / 4 }, { w: 3, contribution: 3 * .4 / 4 }],
        });
    });
    it('should reject invalid steps and zero total weights', () => {
        const d = descriptor();
        const candidate = row('P', [1, 1, 1, 1, 1]);

        for (const steps of [[0, 0, 0, 0, 0], [4, 1, 1, 1, 1], [.5, 1, 1, 1, 1], [-1, 1, 1, 1, 1]]) {
            expect(() => weightedSumAggregator.aggregate(candidate, profile(steps), d)).toThrow(RangeError);
            expect(() => weightedSumAggregator.bound!(pool(), profile(steps), d)).toThrow(RangeError);
        }
    });
});
describe('rerank', () => {
    it('should merge reordered fallback modality scores by id', () => {
        const d = descriptor(['a', 'b']);
        const p = profile([1, 2], d);
        const candidate = row('P', [.2, .8], 'HIGH', p, d);

        candidate.modalities[0]!.w = 1;
        candidate.modalities[0]!.contribution = .05;
        candidate.modalities[1]!.w = 3;
        candidate.modalities[1]!.contribution = .6;
        candidate.modalities.reverse();

        const ranked = rerank(pool([candidate], d), p, d, createAggregatorRegistry().get('FUTURE'));

        expect(ranked[0]!.modalities.map(({
            modality,
            w,
            contribution,
        }) => ({
            modality,
            w,
            contribution,
        }))).toEqual([
            {
                modality: 'b',
                w: 3,
                contribution: .6,
            },
            {
                modality: 'a',
                w: 1,
                contribution: .05,
            },
        ]);
    });
    it('should use score keys, descriptor label ranks, code-point ties, minLabel and limit', () => {
        const d = descriptor(['x']);
        const p = profile([1], d);

        p.limit = 2;
        p.minLabel = 'LOW';

        const entries = [row('z', [.9], 'LOW', p, d), row('\u{10000}', [.5], 'HIGH', p, d), row('\uE000', [.5000000001], 'HIGH', p, d), row('none', [1], 'NONE', p, d)];

        expect(rerank(pool(entries, d), p, d, weightedSumAggregator).map((r) => r.patientId)).toEqual(['\uE000', '\u{10000}']);
        d.presets[0]!.sortMode = 'SCORE';
        expect(rerank(pool(entries, d), p, d, weightedSumAggregator).map((r) => r.patientId)).toEqual(['z', '\uE000']);
        expect(sortKey(.5000000005)).toBe(500000001);
        expect(compareIds('a', 'aa')).toBeLessThan(0);
        expect(compareIds('aa', 'a')).toBeGreaterThan(0);
    });
    it('should match independent scores, preserve order invariance and ignore zero steps without mutation', () => {
        const random = randomGenerator(4242);

        for (const modalities of [['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd']]) {
            const d = descriptor(modalities);

            for (const _trial of Array.from({ length: 60 })) {
                const steps = modalities.map(() => Math.floor(random() * 3) + 1);
                const p = profile(steps, d);
                const entries = Array.from({ length: 25 }, (_, i) => row(String(i), modalities.map(() => random() < .2 ? null : random()), ['HIGH', 'MEDIUM', 'LOW', 'NONE'][i % 4]!, p, d));
                // Compute independent scores after discarding stored aggregate fields.
                const W = steps.reduce((sum, step) => sum + [0, 1, 3, 5][step]!, 0);
                const expected = entries.map((r) => ({
                    ...r,
                    S: r.modalities.reduce((sum, m, i) => sum + [0, 1, 3, 5][steps[i]!]! * (m.assessable ? m.s! : 0), 0) / W,
                    C: r.modalities.reduce((sum, m, i) => sum + (m.assessable ? [0, 1, 3, 5][steps[i]!]! : 0), 0) / W,
                }));
                const input = pool(entries.map((r) => ({
                    ...r,
                    S: -1,
                    C: -1,
                })), d);
                const before = JSON.stringify(input);

                for (const mode of ['LABEL', 'SCORE'] as const) {
                    d.presets[0]!.sortMode = mode;

                    const ranked = rerank(input, p, d, weightedSumAggregator);

                    for (const r of ranked) {
                        expect(r.S).toBeCloseTo(expected.find((e) => e.patientId === r.patientId)!.S, 12);
                        expect(r.C).toBeCloseTo(expected.find((e) => e.patientId === r.patientId)!.C, 12);
                    }

                    const reference = [...expected].sort((a, b) => {
                        const label = mode === 'LABEL' ?
                            d.labels.find((l) => l.id === b.label)!.rank - d.labels.find((l) => l.id === a.label)!.rank : 0;

                        return label || Math.floor(b.S * 1e9 + .5) - Math.floor(a.S * 1e9 + .5) ||
                            compareIds(a.patientId, b.patientId);
                    });

                    expect(ranked.map((r) => r.patientId)).toEqual(reference.map((r) => r.patientId));
                    expect(ranked.map((r) => r.rank)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
                    expect(rerank({ ...input, entries: [...input.entries].reverse() }, p, d, weightedSumAggregator)).toEqual(ranked);
                }

                expect(JSON.stringify(input)).toBe(before);
                p.parameters['weight.a'] = 0;

                const original = entries[0]!;
                const changed = {
                    ...original,
                    modalities: original.modalities.map((m, i) => i ? m : {
                        ...m,
                        s: 1,
                        g: 1,
                        assessable: true,
                    }),
                };

                expect(weightedSumAggregator.aggregate(original, p, d)).toEqual(weightedSumAggregator.aggregate(changed, p, d));
            }
        }
    });
});
