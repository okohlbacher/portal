import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { enableAutoUnmount, flushPromises } from '@vue/test-utils';

import { mountComponent } from '../../../src/testing';

import {
    cases,
} from './helpers';

import DSimilarityIndexStrip from '../../../src/components/core/similarity/DSimilarityIndexStrip.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityIndexStrip', () => {
    it.each(cases)('should collapse temporary focus expansion on leaving the region for $name', async (fixture) => {
        const feature = fixture.view.queryFeatures.find((item) => item.settable);

        if (!feature) {
            return;
        }

        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120);
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(48);

        const { wrapper } = mountComponent(DSimilarityIndexStrip, {
            descriptor: fixture.descriptor,
            features: [feature],
            states: {},
        });

        await flushPromises();

        const chip = wrapper.get(`button[aria-label="${feature.display}: berücksichtigt"]`);
        const toggle = wrapper.findAll('button').find((button) => button.text() === 'Alle 1 Merkmale anzeigen')!;

        vi.spyOn(chip.element, 'getBoundingClientRect').mockReturnValue({ top: 60, bottom: 82 } as DOMRect);
        expect(toggle.attributes('aria-expanded')).toBe('false');
        await chip.trigger('focusin');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        await chip.trigger('focusout', { relatedTarget: toggle.element });
        expect(toggle.attributes('aria-expanded')).toBe('true');

        const outside = document.createElement('button');

        document.body.append(outside);
        await chip.trigger('focusout', { relatedTarget: outside });
        expect(toggle.attributes('aria-expanded')).toBe('false');
        await toggle.trigger('click');
        await chip.trigger('focusin');
        await chip.trigger('focusout', { relatedTarget: outside });
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(wrapper.emitted('update:state')).toBeUndefined();
    });

    it('should name inactive features without changing the chip name or collapse state', async () => {
        const fixture = cases[0];
        const feature = { ...fixture.view.queryFeatures.find((item) => item.settable)!, active: false };
        const { wrapper } = mountComponent(DSimilarityIndexStrip, {
            descriptor: fixture.descriptor,
            features: [feature],
            states: {},
        });

        await flushPromises();

        const flow = wrapper.get('[aria-label="Merkmale des Indexpatienten"]');

        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120);
        expect(flow.attributes('aria-label')).toBe('Merkmale des Indexpatienten');
        await wrapper.setProps({ features: [{ ...feature }] });
        await flushPromises();

        const toggle = wrapper.get('button[aria-expanded]:not([aria-haspopup])');
        const chip = wrapper.get('button[aria-label]');

        expect(chip.attributes('aria-label')).toBe(`${feature.display}: berücksichtigt`);
        expect(chip.text()).toContain('nicht verglichen');
        await wrapper.setProps({ states: { [feature.id]: 'IGNORE' } });
        expect(chip.text()).toContain('nicht berücksichtigt');
        expect(chip.text()).not.toContain('nicht verglichen');
        await wrapper.setProps({ states: {} });
        await toggle.trigger('click');
        await chip.trigger('click');
        await flushPromises();
        expect(wrapper.findAll('[role=menuitemradio][aria-checked=true]')).toHaveLength(1);
        await wrapper.findAll('[role=menuitemradio]')[1].trigger('click');
        await wrapper.setProps({ states: { [feature.id]: 'MUST' } });
        expect(toggle.attributes('aria-expanded')).toBe('true');
    });

    describe.each(cases)('DSimilarityIndexStrip', (fixture) => {
        const {
            descriptor,
            view,

        } = fixture;

        it('should select feature states directly and disable read-only features', async () => {
            const { wrapper } = mountComponent(DSimilarityIndexStrip, {
                descriptor,
                features: view.queryFeatures,
                states: {},
            });

            await flushPromises();

            const feature = view.queryFeatures.find((f) => f.settable);

            if (feature && descriptor.featureStates.states.length) {
                const button = wrapper.findAll('button').find((b) => b.text().includes(feature.display))!;

                for (const [index, state] of descriptor.featureStates.states.entries()) {
                    await button.trigger('click');
                    await flushPromises();
                    expect(wrapper.findAll('[role=menuitemradio][aria-checked=true]')).toHaveLength(1);
                    expect(wrapper.emitted('update:state')?.length ?? 0).toBe(index);
                    await wrapper.findAll('[role=menuitemradio]')[index + 1].trigger('click');
                    await flushPromises();
                    expect(wrapper.emitted('update:state')!.at(-1)).toEqual([feature.id, state]);
                    await wrapper.setProps({ states: { [feature.id]: state } });
                    expect(button.attributes('aria-label')).toContain(state === 'MUST' ? 'muss übereinstimmen' : 'nicht berücksichtigt');
                }
            } else {
                for (const button of wrapper.findAll('button')) {
                    expect(button.attributes()).toHaveProperty('disabled');
                }
            }

            await wrapper.setProps({ features: [] });
            expect(wrapper.find('section').exists()).toBe(false);
            wrapper.unmount();
        });
    });
});

describe('DSimilarityIndexStrip', () => {
    it('should expand and collapse the disclosure without changing feature states', async () => {
        const fixture = cases[0];
        const { wrapper } = mountComponent(DSimilarityIndexStrip, {
            descriptor: fixture.descriptor,
            features: fixture.view.queryFeatures,
            states: {},
        });

        await flushPromises();

        const flow = wrapper.get('[aria-label="Merkmale des Indexpatienten"]');

        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120);
        expect(flow.attributes('aria-label')).toBe('Merkmale des Indexpatienten');
        await wrapper.setProps({ features: [...fixture.view.queryFeatures] });
        await flushPromises();

        const toggle = wrapper.get('button[aria-expanded]:not([aria-haspopup])');

        expect(toggle.text()).toBe(`Alle ${fixture.view.queryFeatures.length} Merkmale anzeigen`);
        expect(toggle.attributes('aria-expanded')).toBe('false');
        // Touch targets of at least 24 px on narrow screens (WCAG 2.5.8).
        expect(toggle.classes()).toContain('max-sm:min-h-6');
        expect(wrapper.findAll('button[aria-label]').every((chip) => chip.classes().includes('max-sm:min-h-6'))).toBe(true);
        await toggle.trigger('click');
        expect(toggle.text()).toBe('Weniger anzeigen');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(wrapper.findAll('button[aria-label]')).toHaveLength(fixture.view.queryFeatures.length);
        await toggle.trigger('click');
        expect(wrapper.emitted('update:state')).toBeUndefined();
        wrapper.unmount();
    });
});

describe('DSimilarityIndexStrip', () => {
    const sample = cases[0];

    describe('DSimilarityIndexStrip', () => {
        it('should offer expansion only when features exceed their measured container', async () => {
            let height = 65;

            vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 65);
            vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height);

            const { wrapper } = mountComponent(DSimilarityIndexStrip, {
                descriptor: sample.descriptor,
                features: sample.view.queryFeatures,
                states: {},
            });

            await flushPromises();

            await flushPromises();
            expect(wrapper.findAll('button').some((button) => button.text().startsWith('Alle '))).toBe(false);
            height = 90;
            await wrapper.setProps({ features: [...sample.view.queryFeatures] });
            await flushPromises();

            const expand = wrapper.findAll('button').find((button) => button.text().startsWith('Alle '))!;

            expect(expand.attributes('aria-expanded')).toBe('false');
            await expand.trigger('click');
            expect(expand.attributes('aria-expanded')).toBe('true');
        });
    });
});

describe('DSimilarityIndexStrip', () => {
    const fixture = cases[0];

    it('should give feature states German visible and accessible names', async () => {
        const feature = fixture.view.queryFeatures.find((f) => f.settable)!;
        const { wrapper } = mountComponent(DSimilarityIndexStrip, {
            descriptor: fixture.descriptor,
            features: [feature],
            states: {},
        });

        await flushPromises();

        for (const [state, label] of Object.entries({
            ON: 'berücksichtigt',
            MUST: 'muss übereinstimmen',
            IGNORE: 'nicht berücksichtigt',
        })) {
            await wrapper.setProps({ states: { [feature.id]: state } });

            if (state !== 'ON') {
                expect(wrapper.get('button').text()).toContain(label);
            }

            expect(wrapper.get('button').attributes('aria-label')).toContain(label);
        }

        wrapper.unmount();
    });
});

describe('DSimilarityIndexStrip', () => {
    const sample = cases[0];

    it('should select IGNORE without expansion and restore feature focus on Escape', async () => {
        const feature = sample.view.queryFeatures.find((f) => f.settable)!;
        const { wrapper } = mountComponent(DSimilarityIndexStrip, {
            descriptor: sample.descriptor,
            features: [feature],
            states: {},
        });

        await flushPromises();

        document.body.append(wrapper.element.parentElement ?? wrapper.element);

        const button = wrapper.get('button[aria-label]');

        await button.trigger('click');
        await flushPromises();
        await wrapper.findAll('[role=menuitemradio]')[2].trigger('click');
        await flushPromises();
        expect(wrapper.emitted('update:state')).toEqual([[feature.id, 'IGNORE']]);
        await button.trigger('click');
        await flushPromises();
        await wrapper.get('[role=menu]').trigger('keydown', { key: 'Escape' });
        await flushPromises();
        expect(wrapper.find('[role=menu]').exists()).toBe(false);
        await vi.waitFor(() => expect(document.activeElement).toBe(button.element));
        expect(wrapper.text()).not.toMatch(/· aktiv|· inaktiv/);
        wrapper.unmount();
    });
});
