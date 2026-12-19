import type { IAggregator, IAggregatorRegistry } from './types';
import { weightedSumAggregator } from './weighted-sum';

/** Creates a registry with WEIGHTED_SUM; duplicate kinds throw and unknown kinds require a server query. */
export function createAggregatorRegistry() : IAggregatorRegistry {
    const aggregators = new Map<string, IAggregator>();
    const registry : IAggregatorRegistry = {
        register(aggregator) {
            if (aggregators.has(aggregator.kind)) {
                throw new Error(`Aggregator already registered: ${aggregator.kind}`);
            }

            aggregators.set(aggregator.kind, aggregator);
        },
        get(kind) {
            return aggregators.get(kind) ?? {
                kind,
                aggregate: (row, _profile, descriptor) => ({
                    S: row.S,
                    C: row.C,
                    perModality: descriptor.modalities.map(({ id }) => {
                        const score = row.modalities.find((modality) => modality.modality === id);

                        return { w: score?.w ?? null, contribution: score?.contribution ?? null };
                    }),
                }),
                needsRequery: () => true,
            };
        },
    };

    registry.register(weightedSumAggregator);

    return registry;
}
