import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { VCFormSelect } from '@vuecs/forms';

import { mountComponent } from '../../../src/testing';

import {
    cases,
} from './helpers';

import DSimilarityMetricPicker from '../../../src/components/core/similarity/DSimilarityMetricPicker.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityMetricPicker', () => {
    it('should hide a single descriptor and emit metric selection', async () => {
        const { metrics } = cases[0].config;
        const { wrapper } = mountComponent(DSimilarityMetricPicker, { metrics, value: metrics[0].id });

        await flushPromises();

        expect(wrapper.getComponent(VCFormSelect).props('options')).toEqual(metrics.map((m) => ({ value: m.id, label: m.label })));
        wrapper.getComponent(VCFormSelect).vm.$emit('update:modelValue', metrics[1].id);
        expect(wrapper.emitted('update:value')).toEqual([[metrics[1].id]]);
        await wrapper.setProps({ metrics: [metrics[0]] });
        expect(wrapper.find('[role=combobox]').exists()).toBe(false);
        wrapper.unmount();
    });
});
