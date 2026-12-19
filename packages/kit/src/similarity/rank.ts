import type {
    IAggregator,
    SimilarityDescriptor,
    SimilarityPool,
    SimilarityProfile,
    SimilarityRow,
} from './types';

/** Compares scores at 1e-9 resolution so values differing only in the last bits tie. */
export function sortKey(score: number) : number {
    return Math.floor(score * 1e9 + 0.5);
}

/** Unicode code-point order, including supplementary-plane ids. */
export function compareIds(a: string, b: string) : number {
    const left = Array.from(a, (value) => value.codePointAt(0)!);
    const right = Array.from(b, (value) => value.codePointAt(0)!);

    for (const [index, value] of left.entries()) {
        if (typeof right[index] === 'undefined') {
            return 1;
        }

        if (value !== right[index]) {
            return value - right[index]!;
        }
    }

    return left.length - right.length;
}

/** Resolves a label's ordinal rank, throwing RangeError for an unknown label. */
export function labelRank(descriptor: SimilarityDescriptor, id: string) : number {
    const label = descriptor.labels.find((item) => item.id === id);

    if (!label) {
        throw new RangeError(`Unknown label: ${id}`);
    }

    return label.rank;
}

/** Resolves the preset's sort mode, throwing RangeError for an unknown preset. */
export function sortMode(descriptor: SimilarityDescriptor, profile: SimilarityProfile) : 'LABEL' | 'SCORE' {
    const preset = descriptor.presets.find((item) => item.id === profile.preset);

    if (!preset) {
        throw new RangeError(`Unknown preset: ${profile.preset}`);
    }

    return preset.sortMode;
}

/** Re-aggregates, filters by minLabel, sorts and renumbers pool entries; labels and evidence stay unchanged. */
export function rerank<T extends SimilarityRow>(
    pool: SimilarityPool<T>,
    profile: SimilarityProfile,
    descriptor: SimilarityDescriptor,
    aggregator: IAggregator,
) : T[] {
    const mode = sortMode(descriptor, profile);

    return pool.entries.map((row) => {
        const scores = aggregator.aggregate(row, profile, descriptor);

        return {
            ...row,
            S: scores.S ?? row.S,
            C: scores.C,
            modalities: row.modalities.map((modality) => {
                const parameter = descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP' && p.modality === modality.modality);

                return {
                    ...modality,
                    step: parameter && modality.step !== null ? profile.parameters[parameter.id] as number : modality.step,
                    ...scores.perModality[descriptor.modalities.findIndex(({ id }) => id === modality.modality)],
                };
            }),
        };
    }).filter((row) => labelRank(descriptor, row.label) >= labelRank(descriptor, profile.minLabel))
        .sort((a, b) => {
            const label = mode === 'LABEL' ? labelRank(descriptor, b.label) - labelRank(descriptor, a.label) : 0;

            return label || sortKey(b.S) - sortKey(a.S) || compareIds(a.patientId, b.patientId);
        }).slice(0, profile.limit).map((row, index) => ({ ...row, rank: index + 1 }));
}
