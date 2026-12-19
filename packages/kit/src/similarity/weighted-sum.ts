import type {
    IAggregator,
    SimilarityDescriptor,
    SimilarityPool,
    SimilarityProfile,
    SimilarityRow,
} from './types';
import {
    labelRank,
    rerank,
    sortKey,
    sortMode,
} from './rank';

/** One weight calculation and zero-total check shared by aggregate and bound. */
function weights(profile: SimilarityProfile, descriptor: SimilarityDescriptor) {
    const values = descriptor.modalities.map(({ id }) => {
        const parameter = descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP' && p.modality === id);
        const step = parameter ? profile.parameters[parameter.id] : undefined;

        if (typeof step !== 'number' || !Number.isSafeInteger(step)) {
            throw new RangeError(`Invalid weight step for ${id}`);
        }

        const weight = descriptor.aggregation.stepWeights?.[step];

        if (typeof weight !== 'number' || weight < 0) {
            throw new RangeError(`Invalid weight step for ${id}`);
        }

        return weight;
    });
    const total = values.reduce((sum, w) => sum + w, 0);

    if (total === 0) {
        throw new RangeError('At least one modality must have a positive weight');
    }

    return { values, total };
}

type PoolList = {
    modality : string,
    tau : number | null,
    tieOverflow : number | null
};

/** Reads metric-private aggregation defensively; missing lists imply tau = 1 and a conservative requery check. */
function lists(pool: SimilarityPool) : PoolList[] {
    const value = pool.aggregation?.lists;

    if (!Array.isArray(value)) {
        return [];
    }

    return value.filter((item) : item is PoolList => item !== null && typeof item === 'object' &&
        typeof item.modality === 'string' && (item.tau === null || typeof item.tau === 'number') &&
        (item.tieOverflow === null || typeof item.tieOverflow === 'number'));
}

function aggregateWeighted(row: SimilarityRow, profile: SimilarityProfile, descriptor: SimilarityDescriptor) {
    const { values, total } = weights(profile, descriptor);
    let S = 0;
    let C = 0;
    const perModality = descriptor.modalities.map(({ id }, index) => {
        const modality = row.modalities.find((item) => item.modality === id);
        const w = values[index]!;
        const assessable = modality?.assessable ?? false;
        const g = assessable ? modality?.g ?? 0 : 0;

        S += w * g;

        if (assessable) {
            C += w;
        }

        return { w, contribution: w * g / total };
    });

    return {
        S: S / total,
        C: C / total,
        perModality,
    };
}

function boundWeighted(pool: SimilarityPool, profile: SimilarityProfile, descriptor: SimilarityDescriptor) {
    const { values, total } = weights(profile, descriptor);
    const poolLists = lists(pool);
    let numerator = 0;

    for (const [index, modality] of descriptor.modalities.entries()) {
        numerator += values[index]! * (poolLists.find((item) => item.modality === modality.id)?.tau ?? 1);
    }

    return numerator / total;
}

export const weightedSumAggregator : IAggregator = Object.freeze<IAggregator>({
    kind: 'WEIGHTED_SUM',
    aggregate: aggregateWeighted,
    bound: boundWeighted,
    needsRequery(_prev, next, result, descriptor) {
        const { pool } = result;

        const blocked = descriptor.aggregation.localRerankBlockedBy.some((id) => next.parameters[id] === true);

        if (!pool || blocked) {
            return true;
        }

        const poolLists = lists(pool);

        const excessiveTies = poolLists.some((list) => list.tau !== 0 &&
            (list.tieOverflow ?? 0) > (descriptor.aggregation.poolListSize ?? 0));

        if (excessiveTies) {
            return true;
        }

        try {
            const outside = descriptor.labels.filter((label) => label.rank >= labelRank(descriptor, next.minLabel) &&
                (pool.outsideByLabel[label.id] ?? 0) > 0);

            if (!outside.length) {
                return false;
            }

            const shown = rerank(pool, next, descriptor, weightedSumAggregator);

            if (shown.length < next.limit) {
                return true;
            }

            const B = sortKey(boundWeighted(pool, next, descriptor));

            if (sortMode(descriptor, next) === 'SCORE') {
                return B >= sortKey(shown[next.limit - 1]!.S);
            }

            return outside.some((label) => shown.some((row) => labelRank(descriptor, row.label) < label.rank ||
                (row.label === label.id && sortKey(row.S) <= B)));
        } catch (e) {
            if (e instanceof RangeError) {
                return true;
            }

            throw e;
        }
    },
});
