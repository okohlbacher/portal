import {
    type IHTTPClient,
    type ISimilarityAPI,
    PreparedQueryAPI,
    SimilarityAPI,
} from '@dnpm-dip/http-kit';
import { QueryAPI } from '../../domains';
import type { IRDHTTPClient } from './types';

export class RDHTTPClient implements IRDHTTPClient {
    readonly query : QueryAPI;

    readonly preparedQuery : PreparedQueryAPI;

    readonly similarity : ISimilarityAPI;

    constructor(client: IHTTPClient) {
        this.query = new QueryAPI({ client });
        this.preparedQuery = new PreparedQueryAPI({ client, useCase: 'rd' });
        this.similarity = new SimilarityAPI({ client, useCase: 'rd' });
    }
}
