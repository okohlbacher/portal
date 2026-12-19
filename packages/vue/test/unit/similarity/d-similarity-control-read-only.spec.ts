import { enableAutoUnmount } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import DSimilarityControlReadOnly from '../../../src/components/core/similarity/DSimilarityControlReadOnly.vue';
import { mountComponent } from '../../../src/testing';
import { cases } from './helpers';

enableAutoUnmount(afterEach);

describe('DSimilarityControlReadOnly', () => {
    it('should display an unsupported value without an editable control', () => {
        const spec = cases[0].descriptor.parameters[0];
        const { wrapper } = mountComponent(DSimilarityControlReadOnly, { spec, value: ['example'] });

        expect(wrapper.text()).toContain(`${spec.label}: ["example"] (nur lesbar)`);
        expect(wrapper.find('input, button, select, [role=slider]').exists()).toBe(false);
        expect(wrapper.emitted('update:value')).toBeUndefined();
    });
});
