import type { ResultCard, UseCase } from '../../shared/types';
import type { IToolContext } from '../types';

export interface ICoding {
    code: string;
    display?: string;
    system?: string;
    version?: string;
}

export interface IMTBGeneCriterion {
    gene: string;
    type?: 'SNV' | 'CNV' | 'Fusion';
    proteinChange?: string;
    dnaChange?: string;
    copyNumber?: ('low-level-gain' | 'high-level-gain' | 'loss')[];
    partner?: string;
    supporting?: boolean;
}

export interface IMTBCriteria {
    diagnoses?: string[];
    morphologies?: string[];
    genes?: { operator: 'and' | 'or'; items: IMTBGeneCriterion[] };
    drugs?: {
        operator: 'and' | 'or'; 
        items: string[]; 
        usage?: ('recommended' | 'used')[] 
    };
    responses?: ('CR' | 'PR' | 'MR' | 'SD' | 'PD' | 'NA')[];
}

export interface IRDDiagnosisCriterion {
    system: 'orpha' | 'icd10gm' | 'alphaid';
    code: string;
}

export interface IRDVariantCriterion {
    gene?: string;
    cDNAChange?: string;
    gDNAChange?: string;
    proteinChange?: string;
}

export interface IRDCriteria {
    diagnoses?: IRDDiagnosisCriterion[];
    hpo?: string[];
    variants?: IRDVariantCriterion[];
}

export type SimplifiedCriteria = IMTBCriteria | IRDCriteria;

export interface IDipQuery {
    id: string;
    criteria?: Record<string, unknown>;
    expiresAfter: number;
}

export interface IPatientMatchCollection {
    size: number;
    entries?: unknown[];
}

export interface IDistributionValue {
    count: number;
    percent: number;
}

export interface IDistributionElement {
    key: unknown;
    value: IDistributionValue;
    children?: IDistributionElement[];
}

export interface IDistribution {
    total: number;
    elements: IDistributionElement[];
}

export interface IDisplayCoding {
    code: string;
    display: string;
}

export interface IRunQueryResult {
    handle: string;
    count: number;
    total?: number;
    /** Share of the site total; absent when the total is unknown. */
    percent?: number;
    criteria: unknown;
    statement: string;
}

export interface IDistributionViewResult {
    kind: 'distribution';
    handle: string;
    view: string;
    part: string;
    unit: string;
    total: number;
    denominator: string;
    rows: {
        key: string;
        label: string;
        count: number;
        percent: number;
    }[];
    other?: { count: number; percent: number };
    note?: string;
}

export interface ITableViewResult {
    kind: 'table';
    handle: string;
    view: string;
    part: string;
    unit: string;
    total?: number;
    /** gene-alterations: number of distinct entity/alteration rows DIP has (not variants or patients). */
    distinctCombinations?: number;
    columns: string[];
    rows: (string | number)[][];
    note?: string;
}

export type ViewResult = IDistributionViewResult | ITableViewResult;

export interface IViewReduction {
    result: ViewResult;
    card: ResultCard;
}

export type QueryToolContext = Pick<IToolContext, 'dip' | 'state' | 'emit' | 'signal'> & { useCase: UseCase };
