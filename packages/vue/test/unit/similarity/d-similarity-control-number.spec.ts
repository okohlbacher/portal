import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { mountComponent } from '../../../src/testing';

import {
    cases,
} from './helpers';

import DSimilarityControlNumber from '../../../src/components/core/similarity/DSimilarityControlNumber.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityControlNumber', () => {
    it('should clamp numeric bounds and reset other invalid input to the profile value', async () => {
        const spec = cases[3].descriptor.parameters.find((p) => p.kind === 'INTEGER')!;
        const { wrapper } = mountComponent(DSimilarityControlNumber, { spec, value: 2 });

        await flushPromises();

        const input = wrapper.get('input');

        await input.setValue(String(spec.max! + 1));
        expect(wrapper.emitted('update:value')!.at(-1)).toEqual([spec.max]);
        await input.setValue(String(spec.min! - 1));
        expect(wrapper.emitted('update:value')!.at(-1)).toEqual([spec.min]);
        await input.setValue('2.5');
        expect(input.element.value).toBe('2');
        await input.setValue('');
        expect(input.element.value).toBe('2');
        expect(wrapper.emitted('update:value')).toHaveLength(2);
        wrapper.unmount();
    });
});
