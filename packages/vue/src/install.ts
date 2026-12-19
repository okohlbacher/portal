import type { App } from 'vue';
import { installSimilarityRegistry } from './components/similarity/registry';
import { installSimilarityWorkspaceStore } from './stores/similarity-workspace';
import { DKVTable } from './components';
import { installHTTPClient } from './core';
import { createQueryEventBus, provideQueryEventBus } from './services';
import { installQueryFilterStore, installQuerySessionStore } from './stores';
import type { InstallOptions } from './types';

export function install(app: App, options: InstallOptions) : void {
    app.component('DKVTable', DKVTable);

    installHTTPClient(app, {
        baseURL: options.baseURL,
        client: options.httpClient,
        timeout: options.timeout,
    });

    const queryEventBus = createQueryEventBus();

    provideQueryEventBus(queryEventBus, app);

    installSimilarityRegistry(app);
    installSimilarityWorkspaceStore(app);

    installQueryFilterStore(app, { queryEventBus });
    installQuerySessionStore(app, { queryEventBus });
}
