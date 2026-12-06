import { weightedSumAggregator } from '../../../src';
import type {
    SimilarityDescriptor,
    SimilarityPool,
    SimilarityProfile,
    SimilarityRow,
} from '../../../src';

/** Creates a weighted-sum descriptor for ranking tests. */
export function descriptor(modalities = ['entity', 'molecular', 'biomarker', 'therapy', 'clinical']) : SimilarityDescriptor {
    return {
        id: 'test',
        modalities: modalities.map((id) => ({ id })),
        parameters: modalities.map((id) => ({
            id: `weight.${id}`,
            kind: 'WEIGHT_STEP',
            visibility: 'USER',
            modality: id,
            default: 1,
        })),
        presets: [{
            id: 'test-preset',
            sortMode: 'LABEL',
            values: {},
        }],
        labels: [{ id: 'HIGH', rank: 3 }, { id: 'MEDIUM', rank: 2 }, { id: 'LOW', rank: 1 }, { id: 'NONE', rank: 0 }],
        defaultMinLabel: 'LOW',
        aggregation: {
            kind: 'WEIGHTED_SUM',
            stepWeights: [0, 1, 3, 5],
            poolListSize: 200,
            localRerankBlockedBy: ['blocking'],
        },
    };
}
/** Creates a test profile with the supplied modality weight steps. */
export function profile(steps = [2, 3, 2, 0, 1], d = descriptor()) : SimilarityProfile {
    return {
        metric: d.id,
        preset: d.presets[0]!.id,
        parameters: Object.fromEntries(d.modalities.map(({ id }, i) => [`weight.${id}`, steps[i]!])),
        featureStates: {},
        minLabel: 'NONE',
        limit: 50,
    };
}
/** Creates a test row and computes its baseline weighted scores. */
export function row(id: string, values: (number | null)[], label = 'HIGH', p = profile(), d = descriptor()) : SimilarityRow {
    const result = {
        patientId: id,
        rank: 1,
        label,
        S: 0,
        C: 0,
        modalities: d.modalities.map(({ id: modality }, i) => ({
            modality,
            s: values[i] ?? null,
            g: values[i] ?? null,
            assessable: values[i] != null,
            step: p.parameters[`weight.${modality}`] as number,
            w: null,
            contribution: null,
        })),
    };
    const scores = weightedSumAggregator.aggregate(result, p, d);

    return {
        ...result,
        S: scores.S!,
        C: scores.C,
    };
}
/** Creates a test pool with no outside candidates or boundary ties. */
export function pool(entries: SimilarityRow[] = [], d = descriptor()) : SimilarityPool {
    return {
        entries,
        outsideByLabel: Object.fromEntries(d.labels.map(({ id }) => [id, 0])),
        aggregation: {
            scoreListSize: entries.length,
            lists: d.modalities.map(({ id }) => ({
                modality: id,
                size: 0,
                tau: 0,
                tieOverflow: 0,
            })),
        },
    };
}
/** Creates a deterministic random-number source for ranking tests. */
export function randomGenerator(seed: number) {
    return () => {
        seed = (seed * 16807) % 2147483647;

        return seed / 2147483647;
    };
}
