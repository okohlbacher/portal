import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
/* eslint-disable vue/one-component-per-file */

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
    injectSimilarityRegistry,
} from '../../../src/components/core/similarity';

import { mountComponent } from '../../../src/testing';

import {
    cases,
} from './helpers';

import DSimilarityControlBoolean from '../../../src/components/core/similarity/DSimilarityControlBoolean.vue';

import DSimilarityControlEnum from '../../../src/components/core/similarity/DSimilarityControlEnum.vue';

import DSimilarityControlNumber from '../../../src/components/core/similarity/DSimilarityControlNumber.vue';

import DSimilarityControlReadOnly from '../../../src/components/core/similarity/DSimilarityControlReadOnly.vue';

import DSimilarityEqualizerColumn from '../../../src/components/core/similarity/DSimilarityEqualizerColumn.vue';

import DSimilarityParameterPanel from '../../../src/components/core/similarity/DSimilarityParameterPanel.vue';
import { VCIcon } from '@vuecs/icon';

import { similarityIcon } from '../../../src/components/core/similarity/icons';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityParameterPanel', () => {
    it.each(cases)('should render each tower icon before its separate complete label for $name', async (fixture) => {
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
        });

        await flushPromises();

        for (const modality of fixture.descriptor.modalities) {
            const weighted = fixture.descriptor.parameters.some((parameter) => parameter.modality === modality.id &&
                parameter.kind === 'WEIGHT_STEP' && parameter.visibility === 'USER');

            if (fixture.descriptor.aggregation.kind === 'WEIGHTED_SUM' && weighted) {
                const head = wrapper.findAll('[title]').find((node) => node.attributes('title') === modality.label && node.text() === modality.label)!;

                expect(head.exists()).toBe(true);

                const icon = head.getComponent(VCIcon);
                const label = Array.from(head.element.children).find((element) => element.textContent === modality.label)!;

                expect(icon.props('name')).toBe(similarityIcon(modality.icon));
                expect(label).toBeDefined();
                expect(label).not.toBe(icon.element);
                expect(label.textContent).toBe(modality.label);
                expect(icon.element.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                expect(head.element.children).toHaveLength(2);

                const row = head.element.parentElement!;
                const slider = row.querySelector('[role=slider]')!;

                expect(slider.getAttribute('aria-label')).toBe(fixture.descriptor.parameters.find((parameter) => parameter.modality === modality.id &&
                    parameter.kind === 'WEIGHT_STEP')!.label);
                expect(head.element.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                expect(row.lastElementChild!.textContent).toMatch(/^(\d+ %|–)$/);
            }
        }
    });

    it('should change weights through the towers only and show their shares and the hint without a radar', async () => {
        const fixture = cases[0];
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
            preset: fixture.view.request.parameters,
        });

        await flushPromises();

        const towers = wrapper.findAllComponents(DSimilarityEqualizerColumn);

        expect(towers.length).toBeGreaterThanOrEqual(3);
        expect(wrapper.findAll('[role=slider]')).toHaveLength(towers.length);
        expect(wrapper.find('svg [role=slider]').exists()).toBe(false);
        expect(wrapper.find('[aria-label="Gewichte ändern"]').exists()).toBe(false);
        expect(wrapper.find('polygon').exists()).toBe(false);
        await towers[0].get('[role=slider]').trigger('keydown', { key: 'ArrowDown' });
        expect(wrapper.emitted('update:parameter')).toHaveLength(1);
        expect(wrapper.text()).toContain('42 %');
        expect(wrapper.text()).toContain('Klicken oder Pfeiltasten');
        expect(wrapper.text()).toContain('Gewicht ändern');
    });

    describe.each(cases)('DSimilarityParameterPanel', (fixture) => {
        const {
            descriptor,
            view,

            config,
        } = fixture;

        it('should follow descriptor weight options and emit each keyboard change once', async () => {
            const { wrapper } = mountComponent(DSimilarityParameterPanel, {
                descriptor,
                parameters: view.request.parameters,
                filters: config.filters,
            });

            await flushPromises();

            const weights = descriptor.parameters.filter((p) => p.kind === 'WEIGHT_STEP' && p.visibility === 'USER');
            const columns = wrapper.findAllComponents(DSimilarityEqualizerColumn);

            expect(columns).toHaveLength(weights.length);

            for (const column of columns) {
                const spec = column.props('spec');
                const slider = column.get('[role=slider]');

                expect(column.findAll('[data-segment]')).toHaveLength(spec.options!.length - 1);
                expect(slider.findAll('button, [tabindex]')).toHaveLength(0);
                expect(column.findAll('[data-segment][aria-hidden="true"]')).toHaveLength(spec.options!.length - 1);
                expect(slider.attributes('aria-valuetext')).toContain(spec.options!.find((o) => o.value === column.props('value'))!.label);
                await slider.trigger('keydown', { key: 'Home' });

                const count = wrapper.emitted('update:parameter')?.length ?? 0;

                await wrapper.setProps({ parameters: { ...view.request.parameters, [spec.id]: spec.options![0].value } });
                expect(slider.attributes('aria-valuenow')).toBe('0');
                expect(slider.attributes('aria-valuetext')).toContain(spec.options![0].label);
                await slider.trigger('keydown', { key: 'ArrowUp' });
                expect(wrapper.emitted('update:parameter')).toHaveLength(count + 1);
                expect(wrapper.emitted('update:parameter')!.at(-1)).toEqual([spec.id, spec.options![1].value]);
                await wrapper.setProps({ parameters: { ...view.request.parameters, [spec.id]: spec.options![1].value } });
                expect(slider.attributes('aria-valuenow')).toBe('1');
                expect(slider.attributes('aria-valuetext')).toContain(spec.options![1].label);
                await slider.trigger('keydown', { key: 'ArrowDown' });
                expect(wrapper.emitted('update:parameter')!.at(-1)).toEqual([spec.id, spec.options![0].value]);
                await wrapper.setProps({ parameters: { ...view.request.parameters, [spec.id]: spec.options![0].value } });

                expect(slider.attributes('aria-valuenow')).toBe('0');
                expect(slider.attributes('aria-valuetext')).toContain(spec.options![0].label);

                const beforeClick = wrapper.emitted('update:parameter')!.length;

                await column.findAll('[data-segment]')[0].trigger('click');
                expect(wrapper.emitted('update:parameter')).toHaveLength(beforeClick + 1);
                expect(wrapper.emitted('update:parameter')!.at(-1)).toEqual([spec.id, spec.options![1].value]);
            }

            wrapper.unmount();
        });
        it('should place controls by modality and handle hidden and unknown kinds', async () => {
            const { wrapper } = mountComponent(DSimilarityParameterPanel, {
                descriptor,
                parameters: view.request.parameters,
                filters: config.filters,
            });

            await flushPromises();

            const specs = [...descriptor.parameters, ...config.filters];

            for (const spec of specs) {
                if (spec.visibility === 'HIDDEN') {
                    expect(wrapper.text()).not.toContain(spec.label);
                } else if (spec.kind !== 'WEIGHT_STEP') {
                    expect(wrapper.text()).toContain(spec.label);
                }
            }

            for (const spec of specs.filter((p) => p.visibility !== 'HIDDEN')) {
                const control = [DSimilarityEqualizerColumn, DSimilarityControlEnum, DSimilarityControlBoolean, DSimilarityControlNumber, DSimilarityControlReadOnly].flatMap((component) => wrapper.findAllComponents(component)).find((c) => c.props('spec')?.id === spec.id);

                expect(control, spec.id).toBeDefined();

                const disclosures = wrapper.findAll('button[aria-controls]');
                const container = disclosures.find((button) => control!.element.closest(`[id="${CSS.escape(button.attributes('aria-controls'))}"]`));
                const tower = descriptor.parameters.some((p) => p.kind === 'WEIGHT_STEP' && p.visibility === 'USER' && p.modality === spec.modality);
                const filter = config.filters.some((p) => p.id === spec.id);

                if (spec.kind === 'STRING_LIST' || filter || (spec.visibility === 'USER' && !tower)) {
                    expect(container?.attributes('aria-label')).toBe(filter ? 'Fallauswahl' : 'Weitere Einstellungen');
                } else if (spec.visibility === 'ADVANCED') {
                    expect(container?.attributes('aria-label')).toBe('Erweitert');
                    expect(container?.attributes('aria-expanded')).toBe('false');
                } else {
                    expect(container?.attributes('aria-label')).toBe(spec.kind === 'WEIGHT_STEP' ? undefined : 'Vergleichsregeln');
                }
            }

            const unknown = specs.filter((p) => p.visibility !== 'HIDDEN' && ['SLIDER_2D', 'STRING_LIST'].includes(p.kind));

            for (const spec of unknown) {
                expect(wrapper.findAllComponents(DSimilarityControlReadOnly).some((c) => c.props('spec').id === spec.id)).toBe(true);
            }

            wrapper.unmount();
        });
    });
});

describe('DSimilarityParameterPanel', () => {
    it('should use registered controls and preserve disabled values', async () => {
        const fixture = cases[3];
        const descriptor = structuredClone(fixture.descriptor);
        const control = defineComponent({
            props: {
                spec: Object,
                value: null,
                disabled: Boolean,
            },
            setup: (p) => () => h('output', `${p.value}:${p.disabled}`),
        });
        const spec = descriptor.parameters.find((p) => p.kind === 'SLIDER_2D')!;
        const trigger = descriptor.parameters.find((p) => p.kind === 'BOOLEAN')!;

        spec.enabledWhen = { parameter: trigger.id, notEquals: false };

        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor,
            parameters: { ...fixture.view.request.parameters, [trigger.id]: false },
        }, {}, {
            onApp: (app) => {
                injectSimilarityRegistry(app).controls.register('SLIDER_2D', control);
            },
        });

        await flushPromises();

        expect(wrapper.findComponent(control).props('disabled')).toBe(true);
        expect(wrapper.findComponent(control).props('value')).toEqual(fixture.view.request.parameters[spec.id]);
        expect(wrapper.emitted('update:parameter')).toBeUndefined();
        wrapper.unmount();
    });
    it('should give consecutive mounts independent registries and control registrations', async () => {
        let first!: ReturnType<typeof injectSimilarityRegistry>;
        const custom = defineComponent({ render: () => h('p', 'Eigene Kontrolle') });
        const props = { descriptor: cases[3].descriptor, parameters: cases[3].view.request.parameters };
        const a = mountComponent(DSimilarityParameterPanel, props, {}, {
            onApp(app) {
                first = injectSimilarityRegistry(app);
                first.controls.register('SLIDER_2D', custom);
            },
        });

        await flushPromises();

        expect(a.wrapper.findComponent(custom).exists()).toBe(true);
        expect(() => first.controls.register('SLIDER_2D', custom)).toThrow();
        a.wrapper.unmount();

        const b = mountComponent(DSimilarityParameterPanel, props, {}, {
            onApp(app) {
                const second = injectSimilarityRegistry(app);

                expect(second).not.toBe(first);
                expect(second.controls.get('SLIDER_2D')).toBe(DSimilarityControlReadOnly);
            },
        });

        await flushPromises();

        expect(b.wrapper.findComponent(custom).exists()).toBe(false);
        b.wrapper.unmount();
        expect(similarityIcon('zz-unknown')).toBe('fa6-solid:circle');
    });
});

describe('DSimilarityParameterPanel', () => {
    const sample = cases[0];

    it('should omit empty parameter disclosures from the diagnosis tower', async () => {
        const fixture = cases.find((c) => c.name === 'RD')!;
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
        });

        await flushPromises();

        const diagnosis = wrapper.findAllComponents(DSimilarityEqualizerColumn).find((column) => column.props('spec').modality === 'diagnosis')!;

        expect(diagnosis.get('[role="slider"]').exists()).toBe(true);
        expect(diagnosis.find('button[aria-expanded]').exists()).toBe(false);
        expect(wrapper.findAll('button[aria-expanded]').length).toBeGreaterThan(0);
        wrapper.unmount();
    });
    it('should omit a repeated weight label while retaining the slider name and distinct labels', async () => {
        const descriptor = structuredClone(sample.descriptor);
        const spec = descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP')!;
        const modality = descriptor.modalities.find((m) => m.id === spec.modality)!;

        spec.label = modality.label;

        const { wrapper } = mountComponent(DSimilarityParameterPanel, { descriptor, parameters: sample.view.request.parameters });

        await flushPromises();

        const column = wrapper.findAllComponents(DSimilarityEqualizerColumn).find((c) => c.props('spec').id === spec.id)!;

        expect(column.get('[role=slider]').attributes('aria-label')).toBe(modality.label);
        expect(column.text()).not.toContain(modality.label);
        spec.label = 'Eigenständige Gewichtsbeschriftung';
        await wrapper.setProps({ descriptor: structuredClone(descriptor) });
        expect(column.get('[role=slider]').attributes('aria-label')).toBe(spec.label);
        wrapper.unmount();
    });
    it('should say why the MTB therapy criterion has no basis at the index patient', async () => {
        const fixture = cases.find((c) => c.name === 'MTB')!;
        const queryAssessable = Object.fromEntries(fixture.descriptor.modalities.map((m) => [m.id, m.id !== 'therapy']));
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
            queryAssessable,
            useCase: 'MTB',
        });

        await flushPromises();

        expect(wrapper.text()).toContain('Ohne Vergleichsgrundlage beim Indexpatienten: Therapie (keine begonnene Therapie)');
        expect(wrapper.text()).not.toContain('Keine Angaben');
        await wrapper.setProps({ useCase: 'RD' });
        expect(wrapper.text()).toContain('Ohne Vergleichsgrundlage beim Indexpatienten: Therapie');
        expect(wrapper.text()).not.toContain('keine begonnene Therapie');
    });
    it.each(cases)('should place missing-data hints below all towers for $name', async (fixture) => {
        const queryAssessable = Object.fromEntries(fixture.descriptor.modalities.map((m) => [m.id, false]));
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
            queryAssessable,
        });

        await flushPromises();

        const labels = fixture.descriptor.modalities.map((m) => m.label).join(', ');

        if (labels) {
            expect(wrapper.text()).toContain(`Ohne Vergleichsgrundlage beim Indexpatienten: ${labels}`);
        } else {
            expect(wrapper.text()).not.toContain('Ohne Vergleichsgrundlage');
        }

        wrapper.unmount();
    });
    it('should keep common tower rows intact when showing a diagnosis hint', async () => {
        const fixture = cases.find((c) => c.name === 'RD')!;
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: fixture.descriptor,
            parameters: fixture.view.request.parameters,
            queryAssessable: { ...fixture.view.queryAssessable, diagnosis: false },
        });

        await flushPromises();

        const columns = wrapper.findAllComponents(DSimilarityEqualizerColumn);

        expect(wrapper.text()).toContain('Ohne Vergleichsgrundlage beim Indexpatienten: Diagnose');
        expect(columns).toHaveLength(4);

        for (const column of columns) {
            expect(column.text()).not.toContain('Ohne Vergleichsgrundlage');
            expect(column.findAll('[role="slider"]')).toHaveLength(1);
            expect(column.get('[role=slider]').attributes('aria-valuetext')).toBeTruthy();
        }

        wrapper.unmount();
    });
});

describe('DSimilarityParameterPanel', () => {
    const fixture = cases[0];

    it('should clamp the last positive tower on ArrowDown, Home and segment selection', async () => {
        const weights = fixture.descriptor.parameters.filter((p) => p.kind === 'WEIGHT_STEP');
        const parameters = { ...fixture.view.request.parameters, ...Object.fromEntries(weights.map((p, i) => [p.id, i ? 0 : 1])) };
        const { wrapper } = mountComponent(DSimilarityParameterPanel, { descriptor: fixture.descriptor, parameters });

        await flushPromises();

        const column = wrapper.findAllComponents(DSimilarityEqualizerColumn).find((c) => c.props('spec').id === weights[0].id)!;

        expect(column.props('minimum')).toBe(1);
        await column.get('[role=slider]').trigger('keydown', { key: 'ArrowDown' });
        await column.get('[role=slider]').trigger('keydown', { key: 'Home' });
        await column.findAll('[data-segment]')[0].trigger('click');
        expect(wrapper.emitted('update:parameter')).toBeUndefined();
        wrapper.unmount();
    });
    it('should leave constraint announcements to the store message', async () => {
        const rd = cases[1];
        const parameters = {
            ...rd.view.request.parameters,
            ...Object.fromEntries(rd.config.filterConstraints[0].parameters.map((id) => [id, false])),
        };
        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor: rd.descriptor,
            parameters,
            filters: rd.config.filters,
            filterConstraints: rd.config.filterConstraints,
        });

        await flushPromises();

        expect(wrapper.find('[role=alert]').exists()).toBe(false);
        wrapper.unmount();
    });
});

describe('DSimilarityParameterPanel', () => {
    it('should group filters and rules and show descriptions, shares and empty-query hints', async () => {
        const fixture = cases[1];
        const descriptor = structuredClone(fixture.descriptor);
        const advanced = descriptor.parameters.find((p) => p.visibility === 'ADVANCED')!;

        advanced.description = 'Sichtbare erweiterte Hilfe';
        descriptor.parameters.push({
            ...advanced,
            id: 'list-help',
            kind: 'STRING_LIST',
            default: [],
            description: 'Sichtbare Listenhilfe',
        });

        const filters = structuredClone(fixture.config.filters);

        filters[0].visibility = 'ADVANCED';

        const { wrapper } = mountComponent(DSimilarityParameterPanel, {
            descriptor,
            filters,
            parameters: { ...fixture.view.request.parameters, 'list-help': [] },
            preset: fixture.view.request.parameters,
            queryAssessable: { [descriptor.modalities[0].id]: false },
        });

        await flushPromises();

        expect(wrapper.get('button[aria-label=Fallauswahl]').attributes('aria-expanded')).toBe('true');

        for (const filter of fixture.config.filters) {
            if (filter.description) {
                expect(wrapper.findAll('p').some((p) => p.text() === filter.description)).toBe(true);
            }
        }

        expect(wrapper.findAllComponents(DSimilarityControlBoolean).filter((control) => control.props('spec').id === filters[0].id)).toHaveLength(1);
        expect(wrapper.text()).toContain(advanced.description);
        expect(wrapper.text()).toContain('Sichtbare Listenhilfe');
        expect(wrapper.text()).toContain('Gewichtung');
        expect(wrapper.text()).toContain('bestimmt die Reihenfolge der Liste');
        expect(wrapper.text()).toContain('Klicken oder Pfeiltasten : Gewicht ändern');
        expect(wrapper.text()).toContain('%');
        expect(wrapper.get('button[aria-label=Vergleichsregeln]').attributes('aria-expanded')).toBe('false');
        expect(wrapper.text()).toContain('wie Vorgabe');
        expect(wrapper.text()).toContain('Erweitert');
        expect(wrapper.text()).toContain('Ohne Vergleichsgrundlage beim Indexpatienten: Diagnose');
        wrapper.unmount();
    });
});
