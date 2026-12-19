import { BaseAPI } from 'hapic';
import { stringifyResourceCollectionMeta } from '../../resource';
import type { ResourceCollectionLoadMeta } from '../../resource';
import type { PatientFilter } from '../patient';
import type {
    IQueryAPI,
    PatientLookup,
    QueryBase,
    QueryCreate,
    QueryPatientDirectory,
} from './types';

export class QueryAPI extends BaseAPI implements IQueryAPI {
    async create(useCase: string, data: QueryCreate) : Promise<QueryBase> {
        const response = await this.client.post(`${useCase}/queries`, data);

        return response.data;
    }

    async getPatientDirectory(useCase: string, id: string, meta?: ResourceCollectionLoadMeta) : Promise<QueryPatientDirectory> {
        const response = await this.client.get(`${useCase}/queries/${id}/patient-directory${stringifyResourceCollectionMeta(meta)}`);

        return response.data;
    }

    async lookupPatient(useCase: string, id: string, patientId: string, exact?: boolean) : Promise<QueryPatientDirectory> {
        const data: PatientLookup = { id: patientId, ...(exact === undefined ? {} : { exact }) };
        const response = await this.client.post(`${useCase}/queries/${id}/patient-directory:lookup`, data);

        return response.data;
    }

    async getOne(
        useCase: string,
        id: string,
    ) : Promise<QueryBase> {
        const response = await this.call({ method: 'GET', url: `${useCase}/queries/${id}` });

        return response.data;
    }

    async getPatientFilter(
        useCase: string,
        id: string,
    ) : Promise<PatientFilter> {
        const response = await this.call({ method: 'GET', url: `${useCase}/queries/${id}/filters/patient` });

        return response.data;
    }
}
