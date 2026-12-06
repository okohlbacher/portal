import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    defineComponent,
    h,
} from 'vue';

import {
    defineSimilarityRenderer,
    injectSimilarityRegistry,
} from '../../../src/components/core/similarity';

import { mountComponent } from '../../../src/testing';

import {
    cases,
} from './helpers';

import DSimilarityExplanation from '../../../src/components/core/similarity/DSimilarityExplanation.vue';

import { z } from 'zod';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityExplanation', () => {
    const emptyExplanation = {
        matches: [],
        facts: [],
        notes: [],
        extra: null,
    };

    it('should preserve array and group order including one-sided matches', async () => {
        const fixture = cases[0];
        const explanation = {
            ...emptyExplanation,
            matches: [
                {
                    query: null,
                    candidate: {
                        id: null,
                        display: 'Nur Vergleichsfall',
                        code: null,
                        detail: null,
                    },
                    relation: null,
                    score: null,
                    inRow: true,
                    group: 'Gruppe B',
                },
                {
                    query: {
                        id: null,
                        display: 'Nur Index',
                        code: null,
                        detail: null,
                    },
                    candidate: null,
                    relation: null,
                    score: null,
                    inRow: true,
                    group: 'Gruppe A',
                },
            ],
        };
        const { wrapper } = mountComponent(DSimilarityExplanation, {
            explanation,
            descriptor: fixture.descriptor,
            row: fixture.result.results[0],
        });

        await flushPromises();

        expect(wrapper.findAll('button[aria-expanded]').map((w) => w.text())).toEqual(['Nur beim Indexpatienten (1)', 'Nur beim Vergleichsfall (1)']);
        expect(wrapper.findAll('h4').map((w) => w.text())).toEqual(['Gruppe A', 'Gruppe B']);
        expect(wrapper.text()).toContain('Nur Vergleichsfall');
        wrapper.unmount();
    });
    it('should validate custom renderer data and fall back using lookup specificity', async () => {
        const fixture = cases[0];
        const modality = fixture.descriptor.modalities[0].id;
        const custom = defineComponent({ props: { modality: String }, setup: (p) => () => h('p', `Spezialansicht ${p.modality}`) });
        const renderer = defineSimilarityRenderer(z.object({ valid: z.literal(true) }), custom);
        const explanation = {
            ...emptyExplanation,
            notes: [{
                code: 'x',
                text: 'Generische Ansicht',
                tone: 'INFO',
                inRow: true,
                group: null,
            }],
            extra: { valid: true },
        };
        let registry!: ReturnType<typeof injectSimilarityRegistry>;
        const { wrapper } = mountComponent(DSimilarityExplanation, {
            descriptor: fixture.descriptor,
            row: fixture.explained.row,
            explanation,
            modality,
        }, {}, {
            onApp(app) {
                registry = injectSimilarityRegistry(app);
                registry.renderers.register({
                    metricId: fixture.descriptor.id,
                    version: '*',
                    modality,
                }, renderer);
            },
        });

        await flushPromises();

        expect(wrapper.text()).toContain('Spezialansicht');
        expect(wrapper.text()).not.toContain('Generische Ansicht');
        await wrapper.setProps({ explanation: { ...explanation, extra: { valid: false } } });
        expect(wrapper.text()).toContain('Generische Ansicht');
        await wrapper.setProps({ modality: null });
        expect(wrapper.findComponent(custom).exists()).toBe(false);

        const exact = {
            metricId: fixture.descriptor.id,
            version: fixture.descriptor.version,
            modality,
        };

        registry.renderers.register(exact, custom);
        expect(registry.renderers.find(exact.metricId, exact.version, modality)).toBe(custom);
        expect(() => registry.renderers.register(exact, custom)).toThrow();
        registry.renderers.register({ ...exact, modality: '*' }, custom);
        expect(registry.renderers.find(exact.metricId, exact.version, null)).toBe(custom);
        wrapper.unmount();
    });
});
