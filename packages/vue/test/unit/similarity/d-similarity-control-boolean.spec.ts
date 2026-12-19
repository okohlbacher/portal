import { enableAutoUnmount } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import DSimilarityControlBoolean from '../../../src/components/core/similarity/DSimilarityControlBoolean.vue';
import { mountComponent } from '../../../src/testing';
import { cases } from './helpers';

enableAutoUnmount(afterEach);

describe('DSimilarityControlBoolean', () => {
    it('should emit a boolean and respect the disabled state', async () => {
        const spec = cases[3].descriptor.parameters.find((parameter) => parameter.kind === 'BOOLEAN')!;
        const { wrapper } = mountComponent(DSimilarityControlBoolean, { spec, value: false });
        const checkbox = wrapper.get('[role=checkbox]');

        expect(checkbox.attributes('aria-checked')).toBe('false');
        expect(wrapper.text()).toContain(spec.label);
        await checkbox.trigger('click');
        expect(wrapper.emitted('update:value')).toEqual([[true]]);
        await wrapper.setProps({ value: true, disabled: true });
        expect(checkbox.attributes('aria-checked')).toBe('true');
        expect(checkbox.attributes('disabled')).toBeDefined();
        await checkbox.trigger('click');
        expect(wrapper.emitted('update:value')).toHaveLength(1);
    });
});
