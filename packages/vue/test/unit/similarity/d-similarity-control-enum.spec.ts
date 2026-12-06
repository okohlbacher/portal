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

import DSimilarityControlEnum from '../../../src/components/core/similarity/DSimilarityControlEnum.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityControlEnum', () => {
    it('should expose enum selection and emit the chosen option', async () => {
        const fixture = cases[3];

        for (const spec of fixture.descriptor.parameters.filter((p) => p.kind === 'ENUM')) {
            const { wrapper } = mountComponent(DSimilarityControlEnum, { spec, value: spec.default });

            await flushPromises();

            expect(wrapper.find('[role=radiogroup]').exists()).toBe(spec.ordered);

            const selected = wrapper.findAll('button').find((b) => b.attributes('aria-checked') === 'true' || b.attributes('aria-pressed') === 'true')!;

            expect(selected.html()).toContain('fa6-solid:check');

            for (const other of wrapper.findAll('button').filter((b) => b.element !== selected.element)) {
                expect(other.html()).not.toContain('fa6-solid:check');
            }

            await wrapper.findAll('button')[0].trigger('click');
            expect(wrapper.emitted('update:value')).toEqual([[spec.options![0].value]]);
            wrapper.unmount();
        }
    });
});
