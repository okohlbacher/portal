import { BaseAPI } from 'hapic';
import { stringifyResourceCollectionMeta } from '../../resource';
import type { ResourceCollectionLoadMeta } from '../../resource';
import type { PatientFilter } from '../patient';
import type {
    IQueryAPI,
    PatientLookup,
    QueryBase,
    QueryCreate,
    QueryPatientMatches,
} from './types';

export class QueryAPI extends BaseAPI implements IQueryAPI {
    async create(useCase: string, data: QueryCreate) : Promise<QueryBase> {
        const response = await this.client.post(`${useCase}/queries`, data);

        return response.data;
    }

    async getPatientMatches(useCase: string, id: string, meta?: ResourceCollectionLoadMeta) : Promise<QueryPatientMatches> {
        const response = await this.client.get(`${useCase}/queries/${id}/patient-matches${stringifyResourceCollectionMeta(meta)}`);

        return response.data;
    }

    async lookupPatient(useCase: string, id: string, patientId: string) : Promise<QueryPatientMatches> {
        const data: PatientLookup = { id: patientId };
        const response = await this.client.post(`${useCase}/queries/${id}/patient-matches:lookup`, data);

        return response.data;
    }

    async getOne(
        useCase: string,
        id: string,
    ) : Promise<QueryBase> {
        const response = await this.client.get(`${useCase}/queries/${id}`);

        return response.data;
    }

    async getPatientFilter(
        useCase: string,
        id: string,
    ) : Promise<PatientFilter> {
        const response = await this.client.get(`${useCase}/queries/${id}/filters/patient`);

        return response.data;
    }
}
