import { compareIds } from './rank';
import type {
    SimilarityDescriptor,
    SimilarityParameter,
    SimilarityProfile,
    SimilarityProfileOverrides,
} from './types';

/** Deduplicates and sorts string-list values, leaving other parameter kinds unchanged. */
export function normalizeParameterValue(spec: SimilarityParameter, value: unknown) : unknown {
    return spec.kind === 'STRING_LIST' && Array.isArray(value) ? [...new Set(value as string[])].sort(compareIds) : value;
}

/** Canonical states for known query features; ON entries are omitted. */
export function canonicalFeatureStates(states: Record<string, string>, queryFeatures?: readonly { id : string }[]) : Record<string, 'MUST' | 'IGNORE'> {
    const ids = queryFeatures ? new Set(queryFeatures.map(({ id }) => id)) : undefined;

    return Object.fromEntries(Object.keys(states).sort(compareIds)
        .filter((id) => (!ids || ids.has(id)) && (states[id] === 'MUST' || states[id] === 'IGNORE')).map((id) => [id, states[id] as 'MUST' | 'IGNORE']));
}

/** Merges preset defaults and visible overrides, keeping hidden defaults; overrides.limit must be the configured default or applied limit. */
export function effectiveProfile(
    descriptor: SimilarityDescriptor,
    presetId: string,
    overrides: SimilarityProfileOverrides,
    presetFeatureStates: Record<string, Record<string, string>>,
    filters: readonly SimilarityParameter[],
) : SimilarityProfile {
    const preset = descriptor.presets.find(({ id }) => id === presetId);

    if (!preset) {
        throw new RangeError(`Unknown preset: ${presetId}`);
    }

    if (typeof overrides.limit === 'undefined') {
        throw new RangeError('effectiveProfile: overrides.limit is required (config.limits.defaultLimit or the applied limit)');
    }

    const parameters = Object.fromEntries([...descriptor.parameters, ...filters].map((spec) => {
        const sources = spec.visibility === 'HIDDEN' ? [preset.values] : [overrides.parameters, preset.values];
        const source = sources.find((values) => values && Object.hasOwn(values, spec.id) && typeof values[spec.id] !== 'undefined');

        return [spec.id, normalizeParameterValue(spec, source ? source[spec.id] : spec.default)];
    }));

    return {
        metric: descriptor.id,
        preset: presetId,
        parameters,
        featureStates: canonicalFeatureStates(overrides.featureStates ?? presetFeatureStates[presetId] ?? {}),
        minLabel: overrides.minLabel ?? descriptor.defaultMinLabel,
        limit: overrides.limit,
    };
}
