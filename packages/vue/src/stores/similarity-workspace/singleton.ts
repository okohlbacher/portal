import type { Pinia } from 'pinia';
import type { App } from 'vue';
import { inject, provide } from '../../core';
import type { SimilarityWorkspaceStore, SimilarityWorkspaceStoreDefinition } from './types';

const StoreSymbol = Symbol.for('SimilarityWorkspaceStore');

export function useSimilarityWorkspaceStore(pinia? : Pinia, app? : App) : SimilarityWorkspaceStore {
    const instance = injectSimilarityWorkspaceStore(app);

    if (!instance) {
        throw new Error('The store has not been injected in the app context.');
    }

    return instance(pinia);
}

export function injectSimilarityWorkspaceStore(app? : App) : SimilarityWorkspaceStoreDefinition {
    const instance = inject<SimilarityWorkspaceStoreDefinition>(StoreSymbol, app);

    if (!instance) {
        throw new Error('The store has not been injected in the app context.');
    }

    return instance;
}

export function hasSimilarityWorkspaceStore(app? : App) : boolean {
    return !!inject(StoreSymbol, app);
}

export function provideSimilarityWorkspaceStore(
    store : SimilarityWorkspaceStoreDefinition,
    app? : App,
) {
    provide(StoreSymbol, store, app);
}
