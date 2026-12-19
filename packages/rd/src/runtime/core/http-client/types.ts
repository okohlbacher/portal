import type { IPreparedQueryAPI, ISimilarityAPI } from '@dnpm-dip/http-kit';
import type { IQueryAPI } from '../../domains';

export interface IRDHTTPClient {
    readonly query : IQueryAPI;
    readonly preparedQuery : IPreparedQueryAPI;
    readonly similarity : ISimilarityAPI;
}
