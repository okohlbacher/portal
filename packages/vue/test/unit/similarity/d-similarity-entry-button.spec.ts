import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { VCButton } from '@vuecs/button';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { defineComponent, h } from 'vue';
import { DSimilarityEntryButton } from '../../../src';
import { mountComponent } from '../../../src/testing';
import { apiFor, cases } from './helpers';

enableAutoUnmount(afterEach);

describe('DSimilarityEntryButton', () => {
    it('should omit the entry link when the configuration probe returns not found', async () => {
        const { api } = apiFor(cases[0]);

        api.getConfig.mockRejectedValueOnce({ status: 404 });

        const { wrapper } = mountComponent(DSimilarityEntryButton, {
            api,
            useCase: 'MTB',
            to: '/similarity/patient',
        });

        await flushPromises();
        expect(wrapper.findComponent(VCButton).exists()).toBe(false);
        expect(wrapper.text()).toBe('');
    });

    it('should use the caller target and return path independently of the current location', async () => {
        const { api } = apiFor(cases[0]);
        const to = '/custom/similarity/patient';
        const returnTo = '/custom/query/patients/patient?tab=details';
        const { wrapper } = mountComponent(DSimilarityEntryButton, {
            api,
            useCase: 'MTB',
            to,
            returnTo,
        }, {}, {
            onApp(app) {
                app.component('NuxtLink', defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }));
            },
        });

        await flushPromises();
        expect(wrapper.getComponent(VCButton).vm.$attrs.to).toBe(`${to}?from=${encodeURIComponent(returnTo)}`);
        await wrapper.setProps({ returnTo: undefined });
        expect(wrapper.getComponent(VCButton).vm.$attrs.to).toBe(to);
        expect(api.getConfig).toHaveBeenCalledTimes(1);
    });
});
