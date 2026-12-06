import { defineStore } from 'pinia';
import { type App, watch } from 'vue';
import { hasStoreFactory, injectStore } from '@authup/client-web-kit';
import { injectSimilarityRegistry } from '../../components/core/similarity/registry';
import { createSimilarityWorkspaceStore } from './module';
import { hasSimilarityWorkspaceStore, provideSimilarityWorkspaceStore } from './singleton';

export function installSimilarityWorkspaceStore(app : App) {
    if (hasSimilarityWorkspaceStore(app)) {
        return;
    }

    const registry = injectSimilarityRegistry(app);

    provideSimilarityWorkspaceStore(defineStore('similarityWorkspace', () => {
        const workspace = createSimilarityWorkspaceStore({ registry });

        if (hasStoreFactory(app)) {
            const auth = injectStore(undefined, app);

            watch(() => auth.status, (status) => {
                if (status === 'unauthenticated') {
                    workspace.reset();
                }
            }, { flush: 'sync' });
        }

        return workspace;
    }), app);
}
