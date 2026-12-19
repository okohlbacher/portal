import { BaseAPI } from 'hapic';
import type { BaseAPIContext } from 'hapic';
import type {
    ExplanationRequest,
    ExplanationResult,
    ISimilarityAPI,
    IndexPatientView,
    SearchRequest,
    SearchResult,
    SimilarityConfig,
} from './types';

/** Returns unvalidated similarity JSON; consumers parse responses with similaritySchemas. */
export class SimilarityAPI extends BaseAPI<{ useCase : string }> implements ISimilarityAPI {
    /** Binds similarity endpoints to a use case and the supplied HTTP client. */
    constructor(ctx: Omit<BaseAPIContext, 'options'> & { useCase : string }) {
        super({ client: ctx.client, options: { useCase: ctx.useCase } });
    }

    /** Fetches the available metrics, filters and request limits. */
    async getConfig() : Promise<SimilarityConfig> {
        const response = await this.client.get(`${this.options.useCase}/similarity/config`);

        return response.data;
    }

    /** Fetches the index patient's summary and patient-dependent defaults for a metric. */
    async getIndexPatient(patientId: string, metric?: string) : Promise<IndexPatientView> {
        const query = metric ? `?metric=${encodeURIComponent(metric)}` : '';
        const response = await this.client.get(`${this.options.useCase}/similarity/patients/${encodeURIComponent(patientId)}${query}`);

        return response.data;
    }

    /** Searches local candidates with the supplied similarity profile. */
    async search(request: SearchRequest) : Promise<SearchResult> {
        const response = await this.client.post(`${this.options.useCase}/similarity/searches`, request);

        return response.data;
    }

    /** Fetches the full explanation for a displayed candidate and ranking profile. */
    async explain(request: ExplanationRequest) : Promise<ExplanationResult> {
        const response = await this.client.post(`${this.options.useCase}/similarity/explanations`, request);

        return response.data;
    }
}
