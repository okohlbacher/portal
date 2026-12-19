import { createFakeClient } from '@dnpm-dip/http-kit/testing';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { provideToastManager } from '@vuecs/overlays';
import type { FakeHandlerMap } from '@dnpm-dip/http-kit/testing';
import type { Component } from 'vue';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { Router } from 'vue-router';
import { MTBAPIClient, provideHTTPClient } from '../../src/runtime/core/http-client';

export function createModuleClient(handlers: FakeHandlerMap = {}) {
    const client = createFakeClient({ handlers });
    const moduleClient = new MTBAPIClient(client);

    return { client, moduleClient };
}

export function createTestRouter(): Router {
    return createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:path(.*)*', component: { render: () => null } }],
    });
}

export function mountModuleComponent(
    component: Component,
    props: Record<string, any> = {},
    handlers: FakeHandlerMap = {},
    router: Router = createTestRouter(),
) {
    let moduleClient : MTBAPIClient | undefined;

    const mounted = mountComponent(component, props, handlers, {
        onApp: (app, client) => {
            provideToastManager(undefined, app);
            app.component('NuxtLink', defineComponent({ setup: (_props, { attrs, slots }) => () => h('a', { href: attrs.to }, slots.default?.()) }));
            moduleClient = new MTBAPIClient(client);
            provideHTTPClient(moduleClient, app);
            app.use(router);
        },
    });

    return {
        ...mounted,
        moduleClient: moduleClient as MTBAPIClient,
        router,
    };
}
