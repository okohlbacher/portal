import type { IPreparedQueryAPI, ISimilarityAPI, IValidationAPI } from '@dnpm-dip/http-kit';
import type { IKaplanMeierAPI, IQueryAPI } from '../../domains';

export interface IMTBAPIClient {
    readonly kaplanMeier : IKaplanMeierAPI;
    readonly preparedQuery : IPreparedQueryAPI;
    readonly query : IQueryAPI;
    readonly validation : IValidationAPI;
    readonly similarity : ISimilarityAPI;
}
