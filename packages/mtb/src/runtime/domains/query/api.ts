import {
    type QuerySummaryDemographics,
    type ResourceCollectionLoadMeta,
    type ResourceCollectionResponse,
    stringifyResourceCollectionMeta,
} from '@dnpm-dip/http-kit';
import type { URLQueryRecord } from '@dnpm-dip/kit';
import type { KMSurvivalReport } from '@dnpm-dip/vue';
import { QueryRequestMode } from '@dnpm-dip/http-kit';
import { BaseAPI } from 'hapic';
import { serializeURLQueryRecord } from '@dnpm-dip/kit';
import type { PatientMatch, PatientRecord } from '../patient';
import type {
    IQueryAPI,
    QueryCoarseTherapyResponse,
    QueryDiagnosisFilter,
    QueryGeneAlterationInfo,
    QuerySession,
    QuerySessionCreate,
    QuerySummaryGeneAlterationDistribution,
    QuerySummaryMedication,
    QuerySummaryTumorDiagnostics,
    QueryTherapyImplementedFilter,
    QueryTherapyRecommendedFilter,
    QueryTherapyResponse,
} from './types';

export class QueryAPI extends BaseAPI implements IQueryAPI {
    /**
     * Create a query session.
     *
     * @param query
     */
    async submit(query: QuerySessionCreate) : Promise<QuerySession> {
        query.mode = query.mode || { code: QueryRequestMode.LOCAL };

        const response = await this.call({
            method: 'POST',
            url: 'mtb/queries',
            body: query,
        });

        return response.data;
    }

    async getOne(id: string) : Promise<QuerySession> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${id}` });

        return response.data;
    }

    /**
     * Refresh the query session.
     *
     * @param id
     * @param query
     */
    async update(id: string, query?: QuerySessionCreate) : Promise<QuerySession> {
        const response = await this.call({
            method: 'PUT',
            url: `mtb/queries/${id}`,
            body: query,
        });

        return response.data;
    }

    // --------------------------------------------------------------------

    async getDiagnosisFilter(id: string) : Promise<QueryDiagnosisFilter> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${id}/filters/diagnosis` });

        return response.data;
    }

    async getTherapyImplementedFilter(id: string) : Promise<QueryTherapyImplementedFilter> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${id}/filters/therapy` });

        return response.data;
    }

    async getTherapyRecommendedFilter(id: string) : Promise<QueryTherapyRecommendedFilter> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${id}/filters/therapy-recommendation` });

        return response.data;
    }

    // --------------------------------------------------------------------

    /**
     * Get all patients in the context of a specific query.
     * @param id
     * @param meta
     * @throws ClientError
     */
    async getPatients(id: string, meta?: ResourceCollectionLoadMeta) : Promise<ResourceCollectionResponse<PatientMatch>> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${id}/patient-matches${stringifyResourceCollectionMeta(meta)}` });

        return response.data;
    }

    async getPatientRecord(queryId: string, patientId: string) : Promise<PatientRecord> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/patient-record/${encodeURIComponent(patientId)}` });

        return response.data;
    }

    // --------------------------------------------------------------------

    async getKaplanMeierStatistics(
        queryId: string,
        type?: string,
        grouping?: string,
    ) : Promise<KMSurvivalReport> {
        const qParts : string[] = [];

        if (type) {
            qParts.push(`type=${type}`);
        }

        if (grouping) {
            qParts.push(`grouping=${grouping}`);
        }

        const qs = qParts.length > 0 ? `?${qParts.join('&')}` : '';
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/survival-statistics${qs}` });

        return response.data;
    }

    async getTherapyResponses(
        queryId: string,
        meta: ResourceCollectionLoadMeta = {},
    ) : Promise<ResourceCollectionResponse<QueryTherapyResponse>> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/therapy-responses${stringifyResourceCollectionMeta(meta)}` });

        return response.data;
    }

    async getCoarseTherapyResponses(
        queryId: string,
        meta: ResourceCollectionLoadMeta = {},
    ) : Promise<ResourceCollectionResponse<QueryCoarseTherapyResponse>> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/coarse-therapy-responses${stringifyResourceCollectionMeta(meta)}` });

        return response.data;
    }

    async getGeneAlterationInfos(
        queryId: string,
        meta: ResourceCollectionLoadMeta = {},
    ) : Promise<ResourceCollectionResponse<QueryGeneAlterationInfo>> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/gene-alterations${stringifyResourceCollectionMeta(meta)}` });

        return response.data;
    }

    async getGeneAlterationDistributions(
        queryId: string,
        meta: ResourceCollectionLoadMeta = {},
    ) : Promise<ResourceCollectionResponse<QuerySummaryGeneAlterationDistribution>> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/altered-gene-distributions${stringifyResourceCollectionMeta(meta)}` });

        return response.data;
    }

    async getTumorDiagnostics(queryId: string, query?: URLQueryRecord) : Promise<QuerySummaryTumorDiagnostics> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/tumor-diagnostics${this.buildRequestQueryString(query)}` });

        return response.data;
    }

    async getMedication(queryId: string, query?: URLQueryRecord) : Promise<QuerySummaryMedication> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/medication${this.buildRequestQueryString(query)}` });

        return response.data;
    }

    async getDemographics(queryId: string, query?: URLQueryRecord) : Promise<QuerySummaryDemographics> {
        const response = await this.call({ method: 'GET', url: `mtb/queries/${queryId}/demographics${this.buildRequestQueryString(query)}` });

        return response.data;
    }

    // --------------------------------------------------------------------

    private buildRequestQueryString(query?: URLQueryRecord) {
        let qs : string = '';

        if (typeof query !== 'undefined') {
            qs = serializeURLQueryRecord(query);

            if (qs.length > 0) {
                qs = `?${qs}`;
            }
        }

        return qs;
    }
}
