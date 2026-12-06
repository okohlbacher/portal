import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    createSimilarityRegistry,
} from '../../../src/components/core/similarity';

import { mountComponent } from '../../../src/testing';

import {
    apiFor,
    cases,
} from './helpers';

import { createSimilarityWorkspaceStore } from '../../../src/stores/similarity-workspace/module';

import DSimilarityControlEnum from '../../../src/components/core/similarity/DSimilarityControlEnum.vue';

import DSimilarityPresetPicker from '../../../src/components/core/similarity/DSimilarityPresetPicker.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityPresetPicker', () => {
    describe.each(cases)('DSimilarityPresetPicker', (fixture) => {
        const {
            descriptor,
            view,

        } = fixture;

        it('should show preset labels, selection and customisation', async () => {
            const { wrapper } = mountComponent(DSimilarityPresetPicker, {
                descriptor,
                value: view.defaultPreset,
                customised: true,
                parametersCustomised: true,
            });

            await flushPromises();

            if (descriptor.presets.length === 1) {
                expect(wrapper.find('[aria-pressed]').exists()).toBe(false);
                await wrapper.get('button').trigger('click');
                expect(wrapper.emitted('update:value')).toEqual([[view.defaultPreset]]);

                return;
            }

            expect(wrapper.text()).toContain('angepasst');

            const selected = wrapper.get('[aria-pressed=true]');

            expect(selected.html()).toContain('fa6-solid:check');

            for (const other of wrapper.findAll('[aria-pressed=false]')) {
                expect(other.html()).not.toContain('fa6-solid:check');
            }

            for (const preset of descriptor.presets) {
                expect(wrapper.text()).toContain(preset.label);
            }

            await wrapper.findAll('button')[0].trigger('click');
            expect(wrapper.emitted('update:value')).toEqual([[descriptor.presets[0].id]]);
            wrapper.unmount();
        });
    });
});

describe('DSimilarityPresetPicker', () => {
    const fixture = cases[0];

    it('should expose selected presets and enum values', async () => {
        const preset = mountComponent(DSimilarityPresetPicker, { descriptor: fixture.descriptor, value: fixture.view.defaultPreset }).wrapper;

        await flushPromises();

        expect(preset.get('[role=group]').attributes('aria-label')).toBe('Vorgaben');

        const selected = preset.get('[aria-pressed=true]');

        expect(selected.html()).toContain('fa6-solid:check');

        const spec = fixture.descriptor.parameters.find((p) => p.kind === 'ENUM')!;
        const control = mountComponent(DSimilarityControlEnum, { spec, value: spec.default }).wrapper;

        await flushPromises();

        const chosen = control.findAll('button').find((b) => b.attributes('aria-checked') === 'true' || b.attributes('aria-pressed') === 'true')!;

        expect(chosen.html()).toContain('fa6-solid:check');
        preset.unmount();
        control.unmount();
    });
});

describe('DSimilarityPresetPicker', () => {
    const sample = cases[0];

    it('should restore the preset request and explain replaced feature states', async () => {
        const { api } = apiFor(sample);
        const store = createSimilarityWorkspaceStore({ registry: createSimilarityRegistry() });

        await store.load(api, 'MTB', sample.view.patientId);
        await store.setFeatureState(sample.view.queryFeatures.find((f) => f.settable)!.id, 'MUST');

        const { preset } = (store.profile.value!);
        const { wrapper } = mountComponent(DSimilarityPresetPicker, {
            descriptor: sample.descriptor,
            value: preset,
            customised: true,
            parametersCustomised: false,
        });

        await flushPromises();

        expect(wrapper.get('[aria-pressed=true]').text()).toContain('(angepasst)');

        const reset = wrapper.findAll('button').find((b) => b.text().includes('Auf Vorgabe zurücksetzen'))!;

        await reset.trigger('click');
        expect(wrapper.emitted('update:value')).toEqual([[preset]]);
        await store.setPreset(preset);
        expect(api.search.mock.calls.at(-1)![0].parameters).toEqual({});
        expect(api.search.mock.calls.at(-1)![0]).not.toHaveProperty('featureStates');
        expect(store.message.value).toBe(`Ihre Festlegungen zu Merkmalen wurden durch die Vorgabe „${sample.descriptor.presets.find((p) => p.id === preset)!.label}“ ersetzt.`);
        await wrapper.setProps({ customised: false });
        expect(wrapper.text()).not.toContain('Auf Vorgabe zurücksetzen');
        wrapper.unmount();
        store.reset();
    });
});
