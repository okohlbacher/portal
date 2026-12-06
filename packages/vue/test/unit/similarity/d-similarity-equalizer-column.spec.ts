import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import DSimilarityResultRow from '../../../src/components/core/similarity/DSimilarityResultRow.vue';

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

import DSimilarityEqualizerColumn from '../../../src/components/core/similarity/DSimilarityEqualizerColumn.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityEqualizerColumn', () => {
    const sample = cases[0];

    describe('DSimilarityEqualizerColumn', () => {
        it('should announce a differing preset without a repeated caption', async () => {
            const spec = sample.descriptor.parameters.find((parameter) => parameter.kind === 'WEIGHT_STEP')!;
            const column = mountComponent(DSimilarityEqualizerColumn, {
                spec,
                value: spec.options![2].value,
                preset: spec.options![1].value,
            }).wrapper;

            await flushPromises();

            expect(column.get('[role="slider"]').attributes('aria-valuetext')).toBe(`${spec.options![2].label} (Vorgabe: ${spec.options![1].label})`);

            expect(column.text()).not.toContain('Vorgabe:');
        });
    });
});

describe('DSimilarityEqualizerColumn', () => {
    const fixture = cases[0];

    it('should expose safe ARIA values for an unknown weight option', async () => {
        const spec = fixture.descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP')!;
        const column = mountComponent(DSimilarityEqualizerColumn, { spec, value: 'unknown' }).wrapper;

        await flushPromises();

        expect(column.get('[role=slider]').attributes('aria-valuenow')).toBe('0');
        expect(column.get('[role=slider]').attributes('aria-valuetext')).toBe(spec.options![0].label);

        const row = fixture.result.results[0];
        const rendered = mountComponent(DSimilarityResultRow, { descriptor: fixture.descriptor, row }).wrapper;

        await flushPromises();

        expect(rendered.findAll('[role=img]')).toHaveLength(0);
        column.unmount();
        rendered.unmount();
    });
});

describe('DSimilarityEqualizerColumn', () => {
    const sample = cases[0];

    it('should describe the preset option when the tower value changes', async () => {
        const spec = sample.descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP')!;
        const { wrapper } = mountComponent(DSimilarityEqualizerColumn, {
            spec,
            value: spec.options![2].value,
            preset: spec.options![1].value,
        });

        await flushPromises();

        expect(wrapper.get('[role=slider]').attributes('aria-valuetext')).toContain(`Vorgabe: ${spec.options![1].label}`);
        await wrapper.setProps({ value: spec.options![1].value });
        expect(wrapper.get('[role=slider]').attributes('aria-valuetext')).toBe(spec.options![1].label);
        wrapper.unmount();
    });
});
