import {
    type QuerySummaryDemographics,
    type ResourceCollectionLoadMeta,
    type ResourceCollectionResponse,
    stringifyResourceCollectionMeta,
} from '@dnpm-dip/http-kit';
import type { URLQueryRecord } from '@dnpm-dip/kit';
import { QueryRequestMode } from '@dnpm-dip/http-kit';
import { BaseAPI } from 'hapic';
import { serializeURLQueryRecord } from '@dnpm-dip/kit';
import type { PatientMatch, PatientRecord } from '../patient';
import type {
    IQueryAPI,
    QueryDiagnosisFilter,
    QueryHpoFilter,
    QuerySession,
    QuerySessionCreate,
    QuerySummaryDiagnostics,
} from './types';

export class QueryAPI extends BaseAPI implements IQueryAPI {
    /**
     * Create a query session.
     *
     * @param query
     */
    async submit(query: QuerySessionCreate) : Promise<QuerySession> {
        query.mode = query.mode || { code: QueryRequestMode.LOCAL };

        const response = await this.client.post('rd/queries', query);

        return response.data;
    }

    async getOne(id: string) : Promise<QuerySession> {
        const response = await this.client.get(`rd/queries/${id}`);

        return response.data;
    }

    /**
     * Refresh the query session.
     *
     * @param id
     * @param query
     */
    async update(id: string, query?: Partial<QuerySessionCreate>) : Promise<QuerySession> {
        const response = await this.client.put(`rd/queries/${id}`, query);

        return response.data;
    }

    async getDiagnosisFilter(id: string) : Promise<QueryDiagnosisFilter> {
        const response = await this.client.get(`rd/queries/${id}/filters/diagnosis`);

        return response.data;
    }

    async getHpoFilter(id: string) : Promise<QueryHpoFilter> {
        const response = await this.client.get(`rd/queries/${id}/filters/hpo`);

        return response.data;
    }

    /**
     * Get all patients in the context of a specific query.
     * @param id
     * @param meta
     * @throws ClientError
     */
    async getPatients(id: string, meta?: ResourceCollectionLoadMeta) : Promise<ResourceCollectionResponse<PatientMatch>> {
        const response = await this.client.get(`rd/queries/${id}/patient-matches${stringifyResourceCollectionMeta(meta)}`);

        return response.data;
    }

    async getDemographics(queryId: string, query?: URLQueryRecord) : Promise<QuerySummaryDemographics> {
        const response = await this.client.get(`rd/queries/${queryId}/demographics${this.buildRequestQueryString(query)}`);

        return response.data;
    }

    async getDiagnostics(queryId: string, query?: URLQueryRecord) : Promise<QuerySummaryDiagnostics> {
        const response = await this.client.get(`rd/queries/${queryId}/diagnostics${this.buildRequestQueryString(query)}`);

        return response.data;
    }

    /**
     * Get an individual patient in the context of a specific query.
     *
     * @param queryId
     * @param patientId
     */
    async getPatientRecord(queryId: string, patientId: string) : Promise<PatientRecord> {
        const response = await this.client.get(`rd/queries/${queryId}/patient-record/${encodeURIComponent(patientId)}`);

        return response.data;
    }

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
