import type { MetricDescriptor, ParameterSpec } from '@dnpm-dip/http-kit';

/** Returns the smallest option that keeps the sum of step weights above zero. */
export function weightMinimum(descriptor : MetricDescriptor, parameters : Record<string, unknown>, spec : ParameterSpec) : unknown {
    const weights = descriptor.aggregation.stepWeights;

    if (descriptor.aggregation.kind !== 'WEIGHTED_SUM' || !weights || spec.kind !== 'WEIGHT_STEP') {
        return undefined;
    }

    const otherWeight = descriptor.parameters.filter((p) => p.kind === 'WEIGHT_STEP' && p.id !== spec.id)
        .reduce((sum, p) => sum + (weights[Number(parameters[p.id])] ?? 0), 0);

    return spec.options?.find((option) => otherWeight + (weights[Number(option.value)] ?? 0) > 0)?.value;
}
