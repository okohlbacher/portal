import type {
    CompactRow,
    EffectiveProfile,
    ExplanationRequest,
    Row,
} from '@dnpm-dip/http-kit';

import type {
    Store as BaseStore,
    StoreDefinition as BaseStoreDefinition,
    _ExtractActionsFromSetupStore,
    _ExtractGettersFromSetupStore,
    _ExtractStateFromSetupStore,
} from 'pinia';

import type { createSimilarityWorkspaceStore } from './module';

export type ComparisonStatus = 'loading' | 'ready' | 'stale' | 'error';
export type Comparison = {
    row : CompactRow,
    request : ExplanationRequest | null,
    ranked : EffectiveProfile | null,
    status : ComparisonStatus,
    explained : Row | null,
    message : string,
    errorTitle? : string
};

type StoreData = ReturnType<typeof createSimilarityWorkspaceStore>;
export type SimilarityWorkspaceStore = BaseStore<
    string,
    _ExtractStateFromSetupStore<StoreData>,
    _ExtractGettersFromSetupStore<StoreData>,
    _ExtractActionsFromSetupStore<StoreData>
>;

export type SimilarityWorkspaceStoreDefinition = BaseStoreDefinition<
    string,
    _ExtractStateFromSetupStore<StoreData>,
    _ExtractGettersFromSetupStore<StoreData>,
    _ExtractActionsFromSetupStore<StoreData>
>;
