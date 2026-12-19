import { fakeResponse } from '@dnpm-dip/http-kit/testing';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { provideToastManager } from '@vuecs/overlays';
import { defineComponent } from 'vue';
import {
    afterEach,
    expect,
    it,
    vi,
} from 'vitest';
import Page from '../../../src/runtime/pages/query/[id].vue';
import { MTBAPIClient, provideHTTPClient } from '../../../src/runtime/core/http-client';
import * as nuxt from '../../utils/nuxt';

enableAutoUnmount(afterEach);
afterEach(() => vi.restoreAllMocks());

it.each([401, 404])('redirects a failed session load inside the captured Nuxt context for %s', async (status) => {
    let loading = false;
    let insideContext = false;
    const runWithContext = vi.fn((fn: () => unknown) => {
        insideContext = true;

        try {
            return fn();
        } finally {
            insideContext = false;
        }
    });
    const useNuxtApp = vi.spyOn(nuxt, 'useNuxtApp').mockImplementation(() => {
        expect(loading).toBe(false);

        return { runWithContext } as never;
    });

    nuxt.navigateTo.mockReset();
    nuxt.navigateTo.mockImplementation(() => {
        expect(insideContext).toBe(true);
    });
    vi.spyOn(nuxt, 'useRoute').mockReturnValue({ params: { id: 'expired-session' }, query: {} } as never);

    let setupResult: Promise<unknown>;
    const Subject = defineComponent({
        setup() {
            const setup = Page.setup as () => Promise<unknown>;

            setupResult = setup();

            return () => null;
        },
    });
    const { client } = mountComponent(Subject, {}, {
        'GET /mtb/queries/expired-session': () => {
            loading = true;

            return fakeResponse(status);
        },
    }, {
        onApp: (app, httpClient) => {
            provideHTTPClient(new MTBAPIClient(httpClient), app);
            provideToastManager(undefined, app);
        },
    });

    await flushPromises();
    await expect(setupResult!).resolves.toHaveProperty('entity.value', null);
    expect(client.requests).toHaveLength(1);
    expect(useNuxtApp).toHaveBeenCalledOnce();
    expect(runWithContext).toHaveBeenCalledOnce();
    expect(nuxt.navigateTo).toHaveBeenCalledExactlyOnceWith({ path: '/mtb/' });
});
