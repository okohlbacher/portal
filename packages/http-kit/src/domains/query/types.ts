import type { ObjectLiteral } from '@dnpm-dip/kit';
import type { ResourceCollectionLoadMeta } from '../../resource';
import type { Coding } from '../coding';
import type { ConnectionPeer } from '../connection-peer';
import type { PatientFilter, PatientMatchBase } from '../patient';
import type { Distribution, ResourceCollectionResponse } from '../types';
import type { MinMaxRange } from '../utility';

/**
 * @see https://github.com/KohlbacherLab/dnpm-dip-service-base/blob/main/src/main/scala/de/dnpm/dip/service/query/Query.scala
 */
export type QueryBase<
    CRITERIA extends ObjectLiteral = ObjectLiteral,
> = {
    id: string,
    submittedAt: string,
    querier: string,
    mode: Coding,
    criteria?: CRITERIA | null,
    /**
     * Validity period (seconds) for the query.
     */
    expiresAfter: number,
    lastUpdate: string,
    peers: ConnectionPeer[]
};

export type QuerySummaryDemographics = {
    siteDistribution: Distribution<Coding>,
    genderDistribution: Distribution<Coding>,
    ageDistribution: Distribution<MinMaxRange>,
};

export type QuerySummaryBase = {
    id: string,
    patientCount: number,
    demographics: QuerySummaryDemographics
};

export interface IQueryAPI {
    create(useCase: string, data: QueryCreate) : Promise<QueryBase>;
    getPatientDirectory(useCase: string, id: string, meta?: ResourceCollectionLoadMeta) : Promise<QueryPatientDirectory>;
    lookupPatient(useCase: string, id: string, patientId: string, exact?: boolean) : Promise<QueryPatientDirectory>;
    getOne(useCase: string, id: string) : Promise<QueryBase>;
    getPatientFilter(useCase: string, id: string) : Promise<PatientFilter>;
}

export type QueryCreate = {
    mode: Coding,
    criteria?: ObjectLiteral | null
};

export type PatientLookup = { id: string, exact?: boolean };

export type PatientDirectoryEntry = PatientMatchBase & {
    mainDiagnosis?: Coding,
    lastBoardDecision?: string,
    /** 4-character short code derived from the pseudonym; not unique. */
    shortId?: string,
    /** Another local patient has the same short code. */
    shortIdShared?: boolean,
    /** RD only: at least one diagnosis is confirmed. */
    solved?: boolean
};

export type QueryPatientDirectory = ResourceCollectionResponse<PatientDirectoryEntry>;
