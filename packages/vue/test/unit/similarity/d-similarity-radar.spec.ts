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

import DSimilarityRadar from '../../../src/components/core/similarity/DSimilarityRadar.vue';





afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityRadar', () => {
    describe.each(cases)('DSimilarityRadar', (fixture) => {
        const {
            descriptor,
            view,

        } = fixture;

        it('should expose descriptor weight sliders only when supported', async () => {
            const props = {
                descriptor,
                parameters: view.request.parameters,
                preset: view.request.parameters,
            };
            const radar = mountComponent(DSimilarityRadar, props).wrapper;

            await flushPromises();

            const visible = descriptor.aggregation.kind === 'WEIGHTED_SUM' && descriptor.modalities.length >= 3;

            expect(radar.find('svg').exists()).toBe(visible);
            expect(radar.find('figure').exists()).toBe(false);

            if (visible) {
                expect(radar.find('[data-preset]').exists()).toBe(false);

                const weight = descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP')!;

                await radar.setProps({ parameters: { ...view.request.parameters, [weight.id]: 1 } });
                expect(radar.find('[data-preset]').exists()).toBe(true);

                for (const [i, modality] of descriptor.modalities.entries()) {
                    const spec = descriptor.parameters.find((p) => p.modality === modality.id && p.kind === 'WEIGHT_STEP')!;
                    const value = spec.id === weight.id ? 1 : view.request.parameters[spec.id];
                    const index = spec.options!.findIndex((o) => o.value === value);
                    const circle = radar.findAll('[role=slider]')[i];

                    expect(circle.attributes('aria-label')).toBe(modality.label);

                    expect(circle.attributes('aria-valuetext')).toContain(spec.options![index].label);
                }

                vi.spyOn(radar.get('svg').element, 'getBoundingClientRect').mockReturnValue({
                    left: 0,
                    top: 0,
                    width: 200,
                    height: 200,
                } as DOMRect);
                await radar.get('svg').trigger('pointerdown', {
                    clientX: 100,
                    clientY: 0,
                    pointerId: 1,
                });
                expect(radar.emitted('update:parameter')!.at(-1)).toEqual([weight.id, weight.options!.at(-1)!.value]);

                const circles = radar.findAll('[role=slider]');

                expect(circles).toHaveLength(descriptor.modalities.length);
                await circles[0].trigger('keydown', { key: 'ArrowDown' });
                expect(radar.emitted('update:parameter')).toHaveLength(2);
            }

            radar.unmount();
        });
    });
});

describe('DSimilarityRadar', () => {
    const sample = cases[0];

    describe('DSimilarityRadar', () => {
        it('should offer the same user weight axes as towers and hide a radar with fewer than three', async () => {
            const descriptor = structuredClone(sample.descriptor);
            const weights = descriptor.parameters.filter((parameter) => parameter.kind === 'WEIGHT_STEP');

            weights[0].visibility = 'HIDDEN';
            weights[1].visibility = 'ADVANCED';

            const { wrapper } = mountComponent(DSimilarityRadar, { descriptor, parameters: sample.view.request.parameters });

            await flushPromises();

            expect(wrapper.findAll('[role="slider"]').map((slider) => slider.attributes('aria-label'))).toEqual(weights.slice(2).map((weight) => weight.label));
            weights[2].visibility = 'HIDDEN';
            await wrapper.setProps({ descriptor: structuredClone(descriptor) });
            expect(wrapper.find('[role="slider"]').exists()).toBe(false);
        });
        it('should clamp an unknown radar weight to zero and allow keyboard adjustment', async () => {
            const spec = sample.descriptor.parameters.find((parameter) => parameter.kind === 'WEIGHT_STEP')!;
            const { wrapper } = mountComponent(DSimilarityRadar, {
                descriptor: sample.descriptor,
                parameters: { ...sample.view.request.parameters, [spec.id]: 'old-value' },
            });

            await flushPromises();

            const slider = wrapper.get(`[role="slider"][aria-label="${spec.label}"]`);

            expect(slider.attributes('aria-valuenow')).toBe('0');
            await slider.trigger('keydown', { key: 'ArrowUp' });
            expect(wrapper.emitted('update:parameter')?.[0]).toEqual([spec.id, spec.options![1].value]);
        });
    });
});

describe('DSimilarityRadar', () => {
    const fixture = cases[0];

    it('should clamp the last weight and disable conditional axes', async () => {
        const descriptor = structuredClone(fixture.descriptor);
        const weights = descriptor.parameters.filter((p) => p.kind === 'WEIGHT_STEP');
        const parameters = { ...fixture.view.request.parameters, ...Object.fromEntries(weights.map((p, i) => [p.id, i ? 0 : 1])) };
        const { wrapper } = mountComponent(DSimilarityRadar, { descriptor, parameters });

        await flushPromises();

        const circle = wrapper.findAll('[role=slider]')[0];

        await circle.trigger('keydown', { key: 'Home' });
        await circle.trigger('keydown', { key: 'ArrowDown' });
        vi.spyOn(wrapper.get('svg').element, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 200,
            height: 200,
        } as DOMRect);
        await wrapper.get('svg').trigger('pointerdown', {
            clientX: 100,
            clientY: 99,
            pointerId: 1,
        });
        expect(wrapper.emitted('update:parameter')).toBeUndefined();
        weights[0].enabledWhen = { parameter: 'switch', notEquals: false };
        await wrapper.setProps({ descriptor, parameters: { ...parameters, switch: false } });
        expect(circle.attributes('aria-disabled')).toBe('true');
        expect(circle.attributes('tabindex')).toBe('-1');
        await circle.trigger('keydown', { key: 'ArrowUp' });
        await wrapper.get('svg').trigger('pointerdown', {
            clientX: 100,
            clientY: 30,
            pointerId: 1,
        });
        expect(wrapper.emitted('update:parameter')).toBeUndefined();
        weights.forEach((p) => {
            p.options = p.options!.slice(0, 3);
        });
        await wrapper.setProps({ descriptor: structuredClone(descriptor) });
        expect(wrapper.get('[role=slider]').attributes('aria-valuemax')).toBe('2');
        wrapper.unmount();
    });
    it('should title every axis and show a circular focus marker only during keyboard focus', async () => {
        const fixture = cases[0];
        const { wrapper } = mountComponent(DSimilarityRadar, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
        });

        await flushPromises();

        const sliders = wrapper.findAll('[role=slider]');

        expect(wrapper.findAll('title').map((title) => title.text())).toEqual(fixture.descriptor.modalities.map((m) => m.label));
        expect(wrapper.find('[role=presentation]').exists()).toBe(false);
        vi.spyOn(sliders[0].element, 'matches').mockReturnValue(true);
        await sliders[0].trigger('focus');
        expect(wrapper.get('[role=presentation]').attributes('aria-hidden')).toBe('true');
        await sliders[0].trigger('blur');
        expect(wrapper.find('[role=presentation]').exists()).toBe(false);
        vi.spyOn(sliders[0].element, 'matches').mockReturnValue(false);
        await sliders[0].trigger('focus');
        expect(wrapper.find('[role=presentation]').exists()).toBe(false);
    });
});
