import { describe, expect, it } from 'vitest';
import { createAggregatorRegistry, rerank } from '../../../src';
import { fixtures } from './fixtures';

describe('rerank', () => {
    it.each(['mtb', 'rd'])('should reproduce the server order for %s', (name) => {
        const result = fixtures[`${name}-search-result`];
        const config = fixtures[`${name}-config`];
        const descriptor = config.metrics.find((metric: { id: string }) => metric.id === result.metric)!;
        const aggregator = createAggregatorRegistry().get(descriptor.aggregation.kind);

        expect(result.pool).not.toBeNull();
        expect(rerank(result.pool, result.request, descriptor, aggregator).map(({ patientId, rank }) => ({ patientId, rank })))
            .toEqual(result.results.map(({ patientId, rank }: { patientId: string, rank: number }) => ({ patientId, rank })));
    });
});
