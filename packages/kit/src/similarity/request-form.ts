import { canonicalFeatureStates, normalizeParameterValue } from './profile';
import type { SimilarityExplanationRequest, SimilarityProfile, SimilarityRequestInput } from './types';

export const contract = 'v0.3';

/** JSON equality ignores object member order, retaining array order. */
export function jsonEqual(a: unknown, b: unknown) : boolean {
    if (a === b) {
        return true;
    }

    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
        return false;
    }

    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, i) => jsonEqual(value, b[i]));
    }

    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;

    return Object.keys(left).length === Object.keys(right).length &&
        Object.keys(left).every((key) => Object.hasOwn(right, key) && jsonEqual(left[key], right[key]));
}

/** Builds canonical visible overrides; preset changes let the server supply patient-dependent defaults. */
export function buildSearchRequest(input: SimilarityRequestInput) {
    const { descriptor, profile } = input;
    const preset = descriptor.presets.find(({ id }) => id === profile.preset);

    if (!preset) {
        throw new RangeError(`Unknown preset: ${profile.preset}`);
    }

    const parameters : Record<string, unknown> = {};

    if (!input.afterPresetChange) {
        for (const spec of [...descriptor.parameters, ...(input.filters ?? [])]) {
            const baseline = normalizeParameterValue(spec, Object.hasOwn(preset.values, spec.id) ? preset.values[spec.id] : spec.default);

            const value = profile.parameters[spec.id];

            if (spec.visibility !== 'HIDDEN' && typeof value !== 'undefined' && !jsonEqual(value, baseline)) {
                parameters[spec.id] = value;
            }
        }
    }

    return {
        contract: input.contract ?? contract,
        useCase: input.useCase,
        indexPatientId: input.indexPatientId,
        metric: profile.metric,
        preset: profile.preset,
        parameters,
        ...(!input.afterPresetChange ? { featureStates: canonicalFeatureStates(profile.featureStates, input.queryFeatures) } : {}),
        minLabel: profile.minLabel,
        limit: profile.limit,
    };
}

/** Adds candidate and displayed weight overrides; ranked is the displayed profile, or the applied profile without local reranking. */
export function buildExplanationRequest(
    input: SimilarityRequestInput & { ranked : SimilarityProfile, patientId : string },
) : SimilarityExplanationRequest {
    const rerank : Record<string, unknown> = {};

    for (const parameter of input.descriptor.parameters) {
        if (parameter.kind === 'WEIGHT_STEP' && !jsonEqual(input.ranked.parameters[parameter.id], input.profile.parameters[parameter.id])) {
            rerank[parameter.id] = input.ranked.parameters[parameter.id];
        }
    }

    return {
        // The narrowing holds because afterPresetChange is false.
        ...(buildSearchRequest({ ...input, afterPresetChange: false }) as Omit<SimilarityExplanationRequest, 'rerank' | 'patientId'>),
        rerank,
        patientId: input.patientId,
    };
}
