/* eslint-disable vue/one-component-per-file */
import DSimilarityParameterPanel from '../../../src/components/core/similarity/DSimilarityParameterPanel.vue';
import DSimilarityCompare from '../../../src/components/core/similarity/DSimilarityCompare.vue';

import DSimilarityResultRow from '../../../src/components/core/similarity/DSimilarityResultRow.vue';
import DSimilarityLabel from '../../../src/components/core/similarity/DSimilarityLabel.vue';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { enableAutoUnmount, flushPromises } from '@vue/test-utils';

import {
    createSSRApp,
    defineComponent,
    h,
} from 'vue';

import {
    type ExplanationResult,
    SimilarityAPI,
} from '@dnpm-dip/http-kit';

import { rerank, weightedSumAggregator } from '@dnpm-dip/kit';

import {
    DSimilarityWorkspace,
    injectSimilarityRegistry,
} from '../../../src/components/core/similarity';

import { type SimilarityWorkspaceStore, installSimilarityWorkspaceStore, useSimilarityWorkspaceStore } from '../../../src/stores/similarity-workspace';

import { mountComponent } from '../../../src/testing';

import {
    apiFor,
    cases,
} from './helpers';

import { installSimilarityRegistry } from '../../../src/components/core/similarity/registry';

import DSimilarityEqualizerColumn from '../../../src/components/core/similarity/DSimilarityEqualizerColumn.vue';

import DSimilarityMetricPicker from '../../../src/components/core/similarity/DSimilarityMetricPicker.vue';

import DSimilarityPresetPicker from '../../../src/components/core/similarity/DSimilarityPresetPicker.vue';

import DSimilarityStatusBar from '../../../src/components/core/similarity/DSimilarityStatusBar.vue';

import { createFakeClient, fakeResponse } from '@dnpm-dip/http-kit/testing';

import { injectSimilarityWorkspaceStore } from '../../../src/stores/similarity-workspace/singleton';

import vuecs from '@vuecs/core';

import { renderToString } from 'vue/server-renderer';

import { createPinia } from 'pinia';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityWorkspace', () => {
    it('should disclose the search profile with its preset, weighting summary and expanded state', async () => {
        const fixture = cases[0];
        const { api } = apiFor(fixture);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        });

        await flushPromises();

        const heading = wrapper.get('h2[id]');
        const toggle = heading.get('button');
        const preset = fixture.descriptor.presets.find((p) => p.id === fixture.view.defaultPreset)!;
        const panel = wrapper.get(`[id="${toggle.attributes('aria-controls')}"]`);
        const shown = () => (panel.element as HTMLElement).style.display !== 'none';

        expect(toggle.text()).toBe(`Suchprofil${preset.label}`);
        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(panel.attributes('role')).toBe('group');
        expect(panel.attributes('aria-labelledby')).toBe(heading.attributes('id'));
        expect(shown()).toBe(false);
        expect(panel.findComponent(DSimilarityMetricPicker).exists()).toBe(true);
        expect(panel.findComponent(DSimilarityPresetPicker).exists()).toBe(true);
        expect(panel.findComponent(DSimilarityParameterPanel).exists()).toBe(true);

        const summary = wrapper.findAll('p').find((p) => p.text().startsWith('Gewichtung:'))!;
        const weights = fixture.descriptor.modalities.map((modality) => {
            const spec = fixture.descriptor.parameters.find((p) => p.modality === modality.id && p.kind === 'WEIGHT_STEP' && p.visibility === 'USER');
            const index = spec ? spec.options!.findIndex((o) => o.value === fixture.view.request.parameters[spec.id]) : -1;

            return index > 0 ? `${modality.label} ${spec!.options![index].label}` : null;
        }).filter((weight) => weight !== null);

        expect(weights.length).toBeGreaterThan(0);
        expect(summary.element.closest('[role=group]')).toBeNull();
        expect(Array.from(summary.element.children, (child) => child.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Gewichtung:', ...weights]);

        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(shown()).toBe(true);
        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(shown()).toBe(false);
    });

    it('should mark the search profile as customised after a weight change', async () => {
        const fixture = cases[0];
        const { api } = apiFor(fixture);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        });

        await flushPromises();

        const toggle = wrapper.get('h2[id] button');

        expect(toggle.text()).not.toContain('(angepasst)');
        await toggle.trigger('click');
        await wrapper.get('[role=group][aria-labelledby] [role=slider]').trigger('keydown', { key: 'Home' });
        await flushPromises();
        expect(toggle.text()).toContain(' (angepasst)');
    });

    it('should keep previous rows busy only until a re-search fails and explain their provenance', async () => {
        const fixture = cases[0];
        const { api } = apiFor(fixture);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        });

        await flushPromises();

        const list = wrapper.get('ul[aria-busy]');
        const { promise, reject } = Promise.withResolvers<never>();

        api.search.mockReturnValueOnce(promise);
        expect(list.attributes('aria-busy')).toBe('false');
        expect(wrapper.text()).not.toContain('Die Liste zeigt noch das Ergebnis der vorherigen Einstellungen.');
        wrapper.getComponent(DSimilarityStatusBar).getComponent({ name: 'VCFormSelect' }).vm.$emit('update:modelValue', fixture.descriptor.labels.at(-1)!.id);
        await flushPromises();
        expect(list.attributes('aria-busy')).toBe('true');
        expect(list.findAll('article')).toHaveLength(fixture.result.results.length);
        expect(wrapper.get('[role=status]').text()).toContain('Ergebnis wird aktualisiert …');
        expect(wrapper.text()).not.toContain('Die Liste zeigt noch das Ergebnis der vorherigen Einstellungen.');
        reject({ status: 500 });
        await flushPromises();
        expect(list.attributes('aria-busy')).toBe('false');
        expect(wrapper.get('[role=alert]').text()).toContain('Die Liste zeigt noch das Ergebnis der vorherigen Einstellungen.');
        expect(wrapper.get('[role=alert] button').text()).toBe('Erneut suchen');
        expect(list.findAll('article')).toHaveLength(fixture.result.results.length);
    });

    it('should show one search error without the previous-result sentence when no rows exist', async () => {
        const fixture = cases[0];
        const { api } = apiFor(fixture);

        api.search.mockRejectedValueOnce({ status: 500 });

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        });

        await flushPromises();
        expect(wrapper.findAll('[role=alert]')).toHaveLength(1);
        expect(wrapper.get('[role=alert]').text()).toContain('Die Suche konnte nicht ausgeführt werden.');
        expect(wrapper.get('[role=alert] button').text()).toBe('Erneut suchen');
        expect(wrapper.text()).not.toContain('Die Liste zeigt noch das Ergebnis der vorherigen Einstellungen.');
        expect(wrapper.text()).not.toContain('Kein Fall erfüllt');
    });

    it('should expose display settings through a named disclosure and retain the previous overview during a search', async () => {
        const fixture = cases[0];
        const { api, result } = apiFor(fixture);
        const response = Promise.withResolvers<typeof result>();
        const overview = vi.fn(() => h('p', 'Vorherige Übersicht'));
        const host = defineComponent({
            setup: () => () => h(DSimilarityWorkspace, {
                api,
                useCase: 'MTB',
                patientId: fixture.view.patientId,
            }, { overview }),
        });
        const { wrapper, pinia } = mountComponent(host);

        await flushPromises();

        const toggle = wrapper.findAll('button').find((button) => button.text() === 'Anzeige')!;

        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(toggle.attributes('aria-controls')).toBeTruthy();
        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(wrapper.get('[aria-label="Anzahl"]').exists()).toBe(true);
        expect(wrapper.get('[aria-label="Mindestübereinstimmung"]').exists()).toBe(true);
        api.search.mockImplementationOnce(() => response.promise);

        const store = injectSimilarityWorkspaceStore(wrapper.vm.$.appContext.app)(pinia);
        const pending = store.apply();

        await flushPromises();
        expect(store.status).toBe('requerying');
        expect(wrapper.text()).toContain('Vorherige Übersicht');
        expect(overview).toHaveBeenLastCalledWith(expect.objectContaining({ overview: result.overview }));
        response.resolve(result);
        await pending;
        await flushPromises();
    });

    it.each(cases)('should render one empty-result status and no overview for $name', async (fixture) => {
        const { api, result } = apiFor(fixture);

        result.results = [];
        result.counts.returned = 0;

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: fixture.config.useCase,
            patientId: fixture.view.patientId,
        });

        await flushPromises();
        expect(wrapper.findAll('[role=status]')).toHaveLength(1);
        expect(wrapper.get('[role=status]').text()).toContain('Kein Fall erfüllt die aktuellen Bedingungen.');
        expect(wrapper.get('[role=status]').text()).toContain('Nehmen Sie „muss übereinstimmen“ bei einem Merkmal zurück oder senken Sie die Mindestübereinstimmung.');
        expect(wrapper.text()).not.toContain('Kein Fall erreicht die Trefferschwelle.');
    });

    it.each([
        [8, 10, '8 von 10 vergleichbaren Fällen angezeigt.'],
        [8, 8, '8 von 8 vergleichbaren Fällen angezeigt.'],
        [8, null, '8 Fälle angezeigt.'],
    ])('should explain the list end for %s returned and %s eligible cases', async (returned, eligible, text) => {
        const fixture = cases[4];
        const { api, result } = apiFor(fixture);

        result.counts.returned = returned as number;
        result.counts.eligible = eligible as number | null;

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: fixture.config.useCase,
            patientId: fixture.view.patientId,
        });

        await flushPromises();
        expect(wrapper.text().replace(/\s+/g, ' ')).toContain(text);
    });

    it('should hide the overview when the result contains no rows', async () => {
        const fixture = cases[4];
        const { api, result } = apiFor(fixture);

        result.results = [];
        result.counts.returned = 0;

        const overview = vi.fn(() => h('p', 'Zusätzliche Übersicht'));
        const host = defineComponent({
            setup: () => () => h(DSimilarityWorkspace, {
                api,
                useCase: fixture.config.useCase,
                patientId: fixture.view.patientId,
            }, { overview }),
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();
        expect(overview).not.toHaveBeenCalled();
        expect(wrapper.find('article').exists()).toBe(false);
        expect(wrapper.text()).toContain('Kein Fall erfüllt die aktuellen Bedingungen.');
        expect(wrapper.text()).not.toContain('Fälle angezeigt.');
        expect(wrapper.text()).not.toContain('vergleichbaren Fällen angezeigt.');
    });

    it.each(cases)('should render only populated controls and keep all sliders in their named group for $name', async (fixture) => {
        const { api } = apiFor(fixture);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: fixture.config.useCase,
            patientId: fixture.view.patientId,
        });

        await flushPromises();

        const group = wrapper.get('[role=group][aria-labelledby]');

        for (const slider of wrapper.findAll('[role=slider]')) {
            expect(group.element.contains(slider.element)).toBe(true);
            expect(slider.attributes('aria-valuetext')).toBeTruthy();
        }

        expect(wrapper.find('figure').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Gewichtsanteile');

        const weighted = fixture.descriptor.parameters.some((spec) => spec.kind === 'WEIGHT_STEP' && spec.visibility === 'USER');

        expect(group.find('[aria-label="Gewichte ändern"]').exists()).toBe(false);
        expect(group.find('svg [role=slider]').exists()).toBe(false);

        if (!weighted) {
            expect(group.text()).not.toContain('Gewichtung');
        }

        if (!fixture.descriptor.parameters.length && !fixture.config.filters.length) {
            expect(group.getComponent(DSimilarityParameterPanel).find('section').exists()).toBe(false);
        }

        if (fixture.descriptor.presets.length === 1) {
            expect(wrapper.getComponent(DSimilarityPresetPicker).find('[aria-pressed]').exists()).toBe(false);
        }
    });

    it.each([
        [0, 'LABEL', 'Sortiert nach Einstufung, innerhalb einer Stufe nach dem gewichteten Wert.'],
        [0, 'SCORE', 'Sortiert nach dem gewichteten Wert. Die Einstufung folgt festen Regeln und ändert sich mit der Gewichtung nicht.'],
        [3, 'LABEL', 'Sortiert nach Einstufung, innerhalb einer Stufe nach dem Ähnlichkeitswert.'],
        [4, 'SCORE', 'Sortiert nach dem Ähnlichkeitswert.'],
    ] as const)('should explain sorting for descriptor %s in mode %s', async (index, sortMode, sentence) => {
        const fixture = cases[index];
        const { api, cfg } = apiFor(fixture);
        const descriptor = cfg.metrics.find((metric) => metric.id === fixture.descriptor.id)!;

        descriptor.presets.forEach((preset) => {
            preset.sortMode = sortMode;
        });

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: fixture.config.useCase,
            patientId: fixture.view.patientId,
        });

        await flushPromises();
        expect(wrapper.text()).toContain(sentence);
    });

    const stale = 'Die Daten haben sich seit der Suche geändert. Bitte neu suchen.';

    describe.each(cases)('DSimilarityWorkspace', (fixture) => {
        it('should keep the dialog open during retry and close on Escape', async () => {
            const { api } = apiFor(fixture);

            api.explain.mockRejectedValueOnce({ status: 500 });

            const held = Promise.withResolvers<ExplanationResult>();

            api.explain.mockReturnValueOnce(held.promise);

            const { wrapper } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: fixture.config.useCase,
                patientId: fixture.view.patientId,
            });

            await flushPromises();

            const root = wrapper.element;

            document.body.append(root.parentElement ?? root);
            await flushPromises();

            const trigger = wrapper.findAll('button').find((b) => b.text().startsWith('Vergleichen'))!;

            (trigger.element as HTMLElement).focus();
            await trigger.trigger('click');
            await flushPromises();

            const retry = wrapper.findAll('button').find((b) => b.text() === 'Erneut versuchen')!;

            (retry.element as HTMLElement).focus();
            await retry.trigger('click');
            await flushPromises();
            expect(wrapper.get('[role=dialog]').attributes('aria-label')).toMatch(/^Vergleich [0-9A-Z]{6} mit [0-9A-Z]{6}$/);
            expect(wrapper.get('[role=dialog] [aria-busy]').attributes('aria-busy')).toBe('true');
            await wrapper.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
            expect(wrapper.find('[role=dialog]').exists()).toBe(false);

            held.resolve(fixture.explained);
            await flushPromises();
            expect(wrapper.find('[role=dialog]').exists()).toBe(false);
            wrapper.unmount();
            root.remove();
        });
        it('should search once and focus the result list after closing a stale comparison', async () => {
            const { api } = apiFor(fixture);

            api.explain.mockRejectedValueOnce({ status: 404 });

            const { wrapper } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: fixture.config.useCase,
                patientId: fixture.view.patientId,
            });

            await flushPromises();

            const root = wrapper.element;

            document.body.append(root.parentElement ?? root);
            await flushPromises();
            await wrapper.findAll('button').find((b) => b.text().startsWith('Vergleichen'))!.trigger('click');
            await flushPromises();
            expect(wrapper.get('[role=dialog]').text()).toContain(stale);
            await wrapper.findAll('button').find((b) => b.text() === 'Neu suchen')!.trigger('click');
            await flushPromises();
            expect(api.search).toHaveBeenCalledTimes(2);
            expect(wrapper.find('[role=dialog]').exists()).toBe(false);
            expect(document.activeElement).toBe(wrapper.get('section[aria-label="Ähnliche Patienten"]').element);
            wrapper.unmount();
            root.remove();
        });
        it('should close on changed props and unmount and ignore late responses', async () => {
            const { api } = apiFor(fixture);
            const held = Promise.withResolvers<ExplanationResult>();

            api.explain.mockReturnValue(held.promise);

            let store!: ReturnType<typeof useSimilarityWorkspaceStore>;
            const { wrapper } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: fixture.config.useCase,
                patientId: fixture.view.patientId,
            }, {}, {
                onApp(app) {
                    store = app.runWithContext(() => useSimilarityWorkspaceStore());
                },
            });

            await flushPromises();

            await flushPromises();
            await wrapper.findAll('button').find((b) => b.text().startsWith('Vergleichen'))!.trigger('click');
            expect(store.comparison?.status).toBe('loading');
            await wrapper.setProps({ patientId: 'another-patient' });
            await flushPromises();
            expect(store.comparison).toBeNull();
            await wrapper.findAll('button').find((b) => b.text().startsWith('Vergleichen'))!.trigger('click');
            expect(store.comparison?.status).toBe('loading');
            wrapper.unmount();
            expect(store.comparison).toBeNull();
            held.resolve(fixture.explained);
            await flushPromises();
            expect(store.comparison).toBeNull();
        });
    });
});

describe('DSimilarityWorkspace', () => {
    it('should render a pool entrant with its label note, summary and bars after a real weight raise', async () => {
        const fixture = cases.find((c) => c.result.pool && c.descriptor.aggregation.kind === 'WEIGHTED_SUM')!;
        const {
            api,
            cfg,
            result,
        } = apiFor(fixture);
        const descriptor = cfg.metrics.find((m) => m.id === result.metric)!;
        const weight = descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP' && Number(result.request.parameters[p.id]) > 0 &&
        p.options!.some((o) => Number(o.value) > Number(result.request.parameters[p.id])))!;
        const raised = weight.options!.find((o) => Number(o.value) > Number(result.request.parameters[weight.id]))!.value;
        const entrant = structuredClone(result.pool!.entries[0]);
        const incumbent = structuredClone(entrant);

        entrant.patientId = 'pool-entrant';
        incumbent.patientId = 'incumbent';

        // The incumbent leads at baseline; raising this modality reverses their scores.
        const baseline = weightedSumAggregator.aggregate(entrant, result.request, descriptor);
        const nextProfile = { ...result.request, parameters: { ...result.request.parameters, [weight.id]: raised } };
        const next = weightedSumAggregator.aggregate(entrant, nextProfile, descriptor);
        const modalityIndex = descriptor.modalities.findIndex((m) => m.id === weight.modality);
        const before = baseline.perModality[modalityIndex].w!;
        const after = next.perModality[modalityIndex].w!;
        const total = baseline.perModality.reduce((sum, m) => sum + m.w!, 0);
        const otherScore = (before + after) / 2 / (total - before);

        for (const row of [entrant, incumbent]) {
            row.label = descriptor.labels.reduce((a, b) => a.rank > b.rank ? a : b).id;
            row.modalities.forEach((m) => {
                m.assessable = true;

                const isRaised = m.modality === weight.modality;

                m.s = row === entrant ? Number(isRaised) : Number(!isRaised) * otherScore;
                m.g = m.s;
            });
        }

        entrant.rowItems = {
            matches: [],
            facts: [],
            notes: [{ text: 'Pool entrant chip', tone: 'INFO' }],
        };
        result.request.limit = 1;
        cfg.limits.defaultLimit = 1;
        result.pool!.entries = [incumbent, entrant];
        result.pool!.outsideByLabel = Object.fromEntries(descriptor.labels.map((l) => [l.id, 0]));
        result.results = rerank(result.pool!, result.request, descriptor, weightedSumAggregator);
        expect(result.results.map((r) => r.patientId)).toEqual([incumbent.patientId]);

        let store!: ReturnType<typeof useSimilarityWorkspaceStore>;
        const host = defineComponent({
            setup: () => () => h(DSimilarityWorkspace, {
                api,
                useCase: cfg.useCase,
                patientId: fixture.view.patientId,
            }, { summary: ({ summary }: { summary: unknown }) => h('p', JSON.stringify(summary)) }),
        });
        const { wrapper } = mountComponent(host, {}, {}, {
            onApp(app) {
                store = app.runWithContext(() => useSimilarityWorkspaceStore());
            },
        });

        await flushPromises();

        await flushPromises();
        expect(wrapper.findAllComponents(DSimilarityResultRow).some((r) => r.props('row').patientId === entrant.patientId)).toBe(false);
        await store.setParameter(weight.id, raised);
        await flushPromises();
        expect(api.search).toHaveBeenCalledTimes(1);

        const row = wrapper.findAllComponents(DSimilarityResultRow).find((r) => r.props('row').patientId === entrant.patientId)!;

        expect(row).toBeDefined();
        expect(row.get('dl').text()).not.toContain('Pool entrant chip');
        expect(row.getComponent(DSimilarityLabel).attributes('title')).toBe('Pool entrant chip');
        expect(row.text()).toContain(JSON.stringify(entrant.summary));
        expect(row.findAll('[role=img]')).toHaveLength(0);
    });
});

describe('DSimilarityWorkspace', () => {
    describe.each(cases)('DSimilarityWorkspace', (fixture) => {
        const {
            descriptor,
            view,
            result,
            config,
        } = fixture;

        it('should render supplied warnings and slot content for every descriptor', async () => {
            const { api } = apiFor(fixture);
            const host = defineComponent({
                setup: () => () => h(DSimilarityWorkspace, {
                    api,
                    useCase: config.useCase,
                    patientId: view.patientId,
                }, {
                    summary: () => h('p', 'Patientenzusammenfassung · Fallzusammenfassung'),
                    overview: () => h('p', 'Übersicht'),
                }),
            });
            const { wrapper } = mountComponent(host);

            await flushPromises();

            await flushPromises();
            expect(wrapper.text()).toContain('Patientenzusammenfassung');
            expect(wrapper.text()).toContain('Fallzusammenfassung');
            expect(wrapper.text()).toContain('Übersicht');
            expect(wrapper.text()).toContain('Ähnliche Patienten');

            for (const warning of result.warnings) {
                expect(wrapper.text()).toContain(warning.text);
            }

            if (fixture.name === 'unseen-total') {
                expect(wrapper.html()).toContain('fa6-solid:circle');
            }

            for (const row of result.results) {
                const label = descriptor.labels.find((l) => l.id === row.label)!;

                expect(wrapper.text()).toContain(`${label.symbol ? `${label.symbol} ` : ''}Übereinstimmung ${label.text}`);
            }

            if (fixture.name.startsWith('unseen')) {
                expect(wrapper.find('[role=slider]').exists()).toBe(false);
                expect(wrapper.findAllComponents(DSimilarityEqualizerColumn)).toHaveLength(0);
            }

            wrapper.unmount();
        });
    });
});

describe('DSimilarityWorkspace', () => {
    it('should switch metrics with one index view request and one search', async () => {
        const fixture = cases[0];
        const toy = cases[2];
        const { api } = apiFor(fixture);

        api.getIndexPatient.mockImplementation(async (_id?: string, metric?: string) => metric === toy.view.metric ? toy.view : fixture.view);

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        });

        await flushPromises();

        await flushPromises();
        expect(wrapper.findAllComponents(DSimilarityEqualizerColumn).length).toBeGreaterThan(0);
        await wrapper.getComponent(DSimilarityMetricPicker).getComponent({ name: 'VCFormSelect' }).vm.$emit('update:modelValue', toy.view.metric);
        await flushPromises();
        expect(api.getIndexPatient).toHaveBeenCalledTimes(2);
        expect(api.search).toHaveBeenCalledTimes(2);
        expect(wrapper.findAllComponents(DSimilarityEqualizerColumn)).toHaveLength(0);
        expect(wrapper.find('[role=slider]').exists()).toBe(false);
        wrapper.unmount();
    });
    it('should use the installed custom aggregator in the mounted workspace store', async () => {
        const fixture = cases[0];
        const { api, cfg } = apiFor(fixture);

        cfg.metrics[0].aggregation.kind = 'TEST_AGGREGATOR';

        const needsRequery = vi.fn(() => false);
        let store!: ReturnType<typeof useSimilarityWorkspaceStore>;
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        }, {}, {
            onApp(app) {
                injectSimilarityRegistry(app).aggregators.register({
                    kind: 'TEST_AGGREGATOR',
                    needsRequery,
                    aggregate(row) {
                        return {
                            S: row.S,
                            C: row.C,
                            perModality: row.modalities.map((m) => ({ w: m.w, contribution: m.contribution })),
                        };
                    },
                });
                store = useSimilarityWorkspaceStore(undefined, app);
            },
        });

        await flushPromises();

        await flushPromises();
        await store.setParameter('weight.entity', 1);
        expect(needsRequery).toHaveBeenCalledTimes(1);
        expect(api.search).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });
});

describe('DSimilarityWorkspace', () => {
    const sample = cases[0];

    describe('DSimilarityWorkspace', () => {
        it('should discard a search response that arrives after leaving the workspace', async () => {
            const { api } = apiFor(sample);
            const response = Promise.withResolvers<typeof sample.result>();

            api.search.mockReturnValueOnce(response.promise);

            const { wrapper, pinia } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: 'MTB',
                patientId: sample.view.patientId,
            });

            await flushPromises();

            await flushPromises();

            const store = injectSimilarityWorkspaceStore(wrapper.vm.$.appContext.app)(pinia);

            expect(store.view).not.toBeNull();
            wrapper.unmount();
            response.resolve(sample.result);
            await flushPromises();
            expect(store.result).toBeNull();
            expect(store.view).toBeNull();
            expect(store.profile).toBeNull();
            expect(store.status).toBe('idle');
        });
        it('should disclose every warning and its complete items in the search hints list', async () => {
            vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
            vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);

            const { api, result } = apiFor(sample);

            result.warnings = [
                {
                    code: 'FIRST',
                    text: 'Erster Hinweis',
                    items: ['Detail eins', 'Detail zwei'],
                },
                {
                    code: 'SECOND',
                    text: 'Zweiter Hinweis',
                    items: ['Weiteres Detail'],
                },
            ];

            const { wrapper } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: 'MTB',
                patientId: sample.view.patientId,
            });

            await flushPromises();

            await flushPromises();

            const hints = wrapper.get('[aria-label="Hinweise zur Suche"]');
            const toggle = wrapper.get('button[aria-controls$="-warnings"]');

            expect(toggle.text()).toBe('Mehr anzeigen');
            expect(toggle.attributes('aria-expanded')).toBe('false');
            await toggle.trigger('click');
            expect(toggle.attributes('aria-expanded')).toBe('true');
            expect(toggle.text()).toBe('Weniger anzeigen');
            expect(hints.text()).toContain('Erster Hinweis Detail eins · Detail zwei');
            expect(hints.text()).toContain('Zweiter Hinweis Weiteres Detail');
        });
        it.each(cases)('should retain the search hints list and disclose overflowing warnings as they arrive for $name', async (fixture) => {
            vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this : HTMLElement) {
                return (this.textContent?.length ?? 0) * 10;
            });
            vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);

            const {
                api,
                result,
                view,
            } = apiFor(fixture);

            result.warnings = [];
            view.warnings = [];

            const { wrapper, pinia } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: fixture.config.useCase,
                patientId: fixture.view.patientId,
            });

            await flushPromises();

            await flushPromises();

            const store = injectSimilarityWorkspaceStore(wrapper.vm.$.appContext.app)(pinia);
            const hints = wrapper.get('[aria-label="Hinweise zur Suche"]');
            const originalList = hints.element;
            const warnings = [
                {
                    code: 'FIRST',
                    text: 'Hinweis eins',
                    items: [],
                },
                {
                    code: 'SECOND',
                    text: 'Hinweis zwei',
                    items: ['Vollständiges Detail'],
                },
                {
                    code: 'THIRD',
                    text: 'Hinweis drei',
                    items: ['Weiteres Detail'],
                },
            ];

            for (const visibleWarnings of [[], warnings.slice(0, 1), warnings.slice(1, 2), warnings, []]) {
                store.result = { ...store.result!, warnings: visibleWarnings };
                await flushPromises();
                expect(wrapper.get('[aria-label="Hinweise zur Suche"]').element).toBe(originalList);
                expect(hints.text().replace(/\s+/g, ' ')).toBe(visibleWarnings
                    .map((warning) => `${warning.text} ${warning.items.join(' · ')}`.trim()).join(' '));

                const toggle = wrapper.findAll('button').find((button) => button.attributes('aria-controls') === hints.attributes('id'));

                expect(!!toggle).toBe(visibleWarnings.some((warning) => warning.items.length > 0));

                if (toggle) {
                    expect(toggle.text()).toBe('Mehr anzeigen');
                    expect(toggle.attributes('aria-expanded')).toBe('false');
                    await toggle.trigger('click');
                    expect(toggle.text()).toBe('Weniger anzeigen');
                    expect(toggle.attributes('aria-expanded')).toBe('true');

                    for (const warning of visibleWarnings) {
                        expect(hints.text()).toContain(warning.text);

                        for (const item of warning.items) {
                            expect(hints.text()).toContain(item);
                        }
                    }

                    await toggle.trigger('click');
                    expect(toggle.attributes('aria-expanded')).toBe('false');
                }
            }
        });
        it('should announce the store constraint message once and clear patient data on leaving', async () => {
            const rd = cases[1];
            const { api } = apiFor(rd);
            const { wrapper, pinia } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: 'RD',
                patientId: rd.view.patientId,
            });

            await flushPromises();

            await flushPromises();

            const store = injectSimilarityWorkspaceStore(wrapper.vm.$.appContext.app)(pinia);
            const constraint = rd.config.filterConstraints[0];

            for (const id of constraint.parameters) {
                await store.setParameter(id, false);
            }

            await flushPromises();
            expect(store.status).toBe('draft');
            expect(wrapper.findAll('[role="alert"]').map((alert) => alert.text())).toEqual([store.message]);
            expect(store.message).toContain(constraint.text);
            expect(wrapper.text().split(constraint.text)).toHaveLength(2);
            wrapper.unmount();
            expect([store.view, store.result, store.profile, store.applied, store.ranked, store.comparison]).toEqual(Array(6).fill(null));
            await store.ensureConfig(api, 'RD');
            expect(api.getConfig).toHaveBeenCalledTimes(1);
        });
        it('should scroll only once after retrying a search', async () => {
            const { api } = apiFor(sample);

            api.search.mockRejectedValueOnce(new Error('Suche fehlgeschlagen'));

            const { wrapper } = mountComponent(DSimilarityWorkspace, {
                api,
                useCase: 'MTB',
                patientId: sample.view.patientId,
            });

            await flushPromises();

            await flushPromises();

            const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
            const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

            await wrapper.findAll('button').find((button) => button.text() === 'Erneut suchen')!.trigger('click');
            await flushPromises();
            expect(scroll.mock.calls.length + windowScroll.mock.calls.length).toBe(1);
        });
    });
});

describe('DSimilarityWorkspace', () => {
    const sample = cases[0];

    it.each([
        [400, 'Ungültiger Wert: limit', 'Ungültiger Wert: limit'],
        [403, 'Forbidden: Zugriff verweigert', 'Zugriff verweigert'],
        [403, null, 'Die Daten konnten nicht geladen werden.'],
        [404, 'Not found: Patient nicht gefunden: stale-id', 'Kein Patient mit diesem Pseudonym gefunden. Der Link ist möglicherweise veraltet oder gehört zu einem anderen Anwendungsfall.'],
        [404, 'Patient nicht gefunden: stale-id', 'Kein Patient mit diesem Pseudonym gefunden. Der Link ist möglicherweise veraltet oder gehört zu einem anderen Anwendungsfall.'],
        [409, 'Unsupported contract, supported: v0.3', 'Unsupported contract, supported: v0.3'],
        [500, 'Server error: similarity service failed', 'similarity service failed'],
        [503, 'Similarity index not ready', 'Similarity index not ready'],
        [503, 'Similarity service not available', 'Similarity service not available'],
        [400, 'Bad request: Ungültiger Wert: limit', 'Ungültiger Wert: limit'],
        [409, 'Conflict: Inkompatibler Vertrag', 'Inkompatibler Vertrag'],
        [503, 'Service unavailable: Index wird aufgebaut', 'Index wird aufgebaut'],
    ] as const)('should display HTTP %s displays only the issue after a status prefix: %s', async (status, details, expected) => {
        vi.useFakeTimers();

        const client = createFakeClient({
            handlers: {
                'GET /mtb/similarity/config': () => sample.config,
                'GET /mtb/similarity/patients/:id': () => fakeResponse(status, details === null ? undefined : { issues: [{ severity: 'error', details }] }),
            },
        });
        const api = new SimilarityAPI({ client, useCase: 'mtb' });
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: 'stale-id',
        });

        await flushPromises();

        try {
            await flushPromises();
            await vi.runAllTimersAsync();
            await flushPromises();
            expect(wrapper.findAll('p').some((p) => p.text() === expected)).toBe(true);

            if (details && details !== expected) {
                expect(wrapper.text()).not.toContain(details);
            }

            expect(client.requests.filter((r) => r.url.includes('/patients/'))).toHaveLength(status === 503 ? 6 : 1);

            // A missing index patient is a state, not a failure: no status code, no retry, and the page is told.
            if (status === 404) {
                expect(wrapper.text()).not.toContain('HTTP 404');
                expect(wrapper.text()).not.toContain('Erneut versuchen');
                expect(wrapper.find('[role=alert]').exists()).toBe(false);
                expect(wrapper.emitted('index-missing')?.at(-1)).toEqual([true]);
            } else {
                expect(wrapper.emitted('index-missing')?.at(-1)).toEqual([false]);
            }
        } finally {
            wrapper.unmount();
            vi.useRealTimers();
        }
    });
});

describe('DSimilarityWorkspace', () => {
    it.each(cases)('should status controls stay outside the live region for $name', async (fixture) => {
        const { api } = apiFor(fixture);
        let store!: SimilarityWorkspaceStore;
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: fixture.config.useCase,
            patientId: fixture.view.patientId,
        }, {}, {
            onApp: (app) => {
                store = useSimilarityWorkspaceStore(undefined, app);
            },
        });

        await flushPromises();

        await flushPromises();

        const status = wrapper.getComponent(DSimilarityStatusBar);

        expect(status.findAll('[role=combobox]')).toHaveLength(1);
        expect(status.findAll('input[type="number"]')).toHaveLength(1);
        expect(status.findAll('details')).toHaveLength(0);

        for (const control of status.findAll('[role=combobox], input, details')) {
            expect(control.element.closest('[aria-live]')).toBeNull();
        }

        expect(status.get('[aria-live="polite"]').text()).toContain(`${fixture.result.counts.checked} Fälle geprüft`);
        store.status = 'requerying';
        await flushPromises();
        expect(status.get('[aria-live="polite"]').text()).toContain('Ergebnis wird aktualisiert …');
        wrapper.unmount();
    });
});

describe('DSimilarityWorkspace', () => {
    const fixture = cases[0];

    it.each(['Escape', 'Schließen'])('should load once, forward comparison scopes and restore row focus after %s', async (action) => {
        const { api } = apiFor(fixture);
        const summary = vi.fn(({ summary, variant: _variant }: { summary: unknown, variant: string }) => h('p', JSON.stringify(summary)));
        const overview = vi.fn((_scope: unknown) => h('p', 'Übersicht'));
        const host = defineComponent({
            setup: () => () => h(DSimilarityWorkspace, {
                api,
                useCase: 'MTB',
                patientId: fixture.view.patientId,
            }, {
                summary,
                overview,
            }),
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        await flushPromises();
        expect(api.getIndexPatient).toHaveBeenCalledTimes(1);
        expect(api.search).toHaveBeenCalledTimes(1);
        expect(summary.mock.calls.some(([scope]) => scope.variant === 'compact')).toBe(true);
        expect(summary.mock.calls.some(([scope]) => scope.variant === 'full')).toBe(false);
        expect(overview).toHaveBeenCalledWith(expect.objectContaining({ variant: 'compact' }));

        const button = wrapper.findAll('button').find((b) => b.text().startsWith('Vergleichen'))!;

        document.body.append(wrapper.element.parentElement ?? wrapper.element);
        button.element.focus();
        await button.trigger('click');

        const dialog = wrapper.getComponent(DSimilarityCompare);

        expect(dialog.props('patient')).toEqual(fixture.view.patient);
        expect(dialog.text()).toContain('Indexpatient');
        expect(dialog.text()).toContain('Vergleichsfall');
        expect(summary.mock.calls.some(([scope]) => JSON.stringify(scope.summary) === JSON.stringify(fixture.view.patient) && scope.variant === 'full')).toBe(true);
        expect(summary.mock.calls.at(-1)![0].summary).toEqual(fixture.result.results[0].summary);
        expect(summary.mock.calls.at(-1)![0].variant).toBe('full');

        if (action === 'Escape') {
            await dialog.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
        } else {
            await dialog.get('button[aria-label="Schließen"]').trigger('click');
        }

        expect(wrapper.findComponent(DSimilarityCompare).exists()).toBe(false);
        expect(document.activeElement).toBe(button.element);
        wrapper.unmount();
    });
    it('should render on the server and makes no service calls', async () => {
        const { api } = apiFor(fixture);
        const app = createSSRApp(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        });

        app.use(createPinia());
        app.use(vuecs);
        installSimilarityRegistry(app);
        installSimilarityWorkspaceStore(app);
        await renderToString(app);
        expect(api.getConfig).not.toHaveBeenCalled();
        expect(api.getIndexPatient).not.toHaveBeenCalled();
        expect(api.search).not.toHaveBeenCalled();
    });
    it('should customised follows parameter equality and feature-state changes', async () => {
        const { api } = apiFor(fixture);
        let store: ReturnType<typeof useSimilarityWorkspaceStore>;
        const host = defineComponent({
            setup() {
                store = useSimilarityWorkspaceStore();

                return () => h(DSimilarityWorkspace, {
                    api,
                    useCase: 'MTB',
                    patientId: fixture.view.patientId,
                });
            },
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        await flushPromises();

        const customised = () => wrapper.getComponent(DSimilarityPresetPicker).props('customised');
        const spec = fixture.descriptor.parameters.find((p) => p.kind === 'ENUM')!;
        const original = store!.profile!.parameters[spec.id];

        expect(customised()).toBe(false);
        await store!.setParameter(spec.id, spec.options!.find((o) => o.value !== original)!.value);
        expect(customised()).toBe(true);
        await store!.setParameter(spec.id, original);
        expect(customised()).toBe(false);
        await store!.setFeatureState(fixture.view.queryFeatures.find((f) => f.settable)!.id, 'IGNORE');
        expect(customised()).toBe(true);
        wrapper.unmount();
    });
    it('should invalid limits and labels leave profile and requests unchanged, input resets', async () => {
        const { api } = apiFor(fixture);
        let store: ReturnType<typeof useSimilarityWorkspaceStore>;
        const host = defineComponent({
            setup() {
                store = useSimilarityWorkspaceStore();

                return () => h(DSimilarityWorkspace, {
                    api,
                    useCase: 'mtb',
                    patientId: fixture.view.patientId,
                });
            },
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        await flushPromises();

        const { limit } = (store!);
        const label = store!.minLabel;
        const input = wrapper.get('input[type=number][max]');

        for (const n of [0, -1, 1.5, fixture.config.limits.maxLimit + 1, NaN, Infinity]) {
            await store!.setLimit(n);
        }

        await store!.setMinLabel('absent');

        for (const value of ['', '0', String(fixture.config.limits.maxLimit + 1)]) {
            await input.setValue(value);
            await flushPromises();
            expect((input.element as HTMLInputElement).value).toBe(String(limit));
        }

        expect(store!.limit).toBe(limit);
        expect(store!.minLabel).toBe(label);
        expect(api.search).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });
});

describe('DSimilarityWorkspace', () => {
    const sample = cases[0];

    it('should show the legend and disclose the full patient summary inline', async () => {
        const { api } = apiFor(sample);
        const host = defineComponent({
            setup: () => () => h(DSimilarityWorkspace, {
                api,
                useCase: 'MTB',
                patientId: sample.view.patientId,
            }, { summary: ({ variant }: { variant: string }) => h('p', { title: 'Kurze Patientendaten' }, variant === 'full' ? 'Ausführliche Patientendaten' : 'Kurze Patientendaten') }),
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        await flushPromises();

        const preset = sample.descriptor.presets.find((p) => p.id === sample.result.request.preset)!;
        const legend = wrapper.get('[data-testid=similarity-legend]');

        expect(legend.text().replace(/\s+/g, ' ')).toContain(`Einstufung (${preset.label}): ${sample.result.labelLegend}`);
        expect(legend.findAll('[aria-hidden=true]').map((glyph) => glyph.text().trim()).filter(Boolean).every((glyph) => /^[●○]+$/.test(glyph))).toBe(true);
        expect(wrapper.findAll('summary').some((s) => s.text() === 'Legende')).toBe(false);

        expect(legend.text()).toContain(preset.sortMode === 'LABEL' ? 'Sortiert nach Einstufung, innerhalb einer Stufe nach dem gewichteten Wert.' : 'Sortiert nach dem gewichteten Wert. Die Einstufung folgt festen Regeln und ändert sich mit der Gewichtung nicht.');
        expect(legend.text()).toContain('Als Treffer zählen Fälle ab Übereinstimmung');
        expect(legend.text()).toContain('Balken: Übereinstimmung je Kriterium');

        const panel = wrapper.get('section[aria-label=Indexpatient]');
        const details = panel.findAll('button').find((button) => button.text().includes('Details'))!;

        expect(panel.find('[title="Kurze Patientendaten"]').exists()).toBe(true);
        expect(panel.text()).not.toContain('Ausführliche Patientendaten');
        expect(details.attributes('aria-expanded')).toBe('false');
        await details.trigger('click');
        expect(details.attributes('aria-expanded')).toBe('true');
        expect(panel.text()).toContain('Ausführliche Patientendaten');
        await details.trigger('click');
        expect(details.attributes('aria-expanded')).toBe('false');
        wrapper.unmount();
    });
    it('should offer retry on search failure and disables status controls with three skeletons on first search', async () => {
        const { api } = apiFor(sample);
        const { promise: gate, resolve: release } = Promise.withResolvers<void>();

        api.search.mockImplementationOnce(async () => {
            await gate;

            return sample.result;
        });

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: sample.view.patientId,
        });

        await flushPromises();

        await flushPromises();

        const status = wrapper.getComponent(DSimilarityStatusBar);

        expect(status.get('[role=combobox]').attributes('disabled')).toBeDefined();
        expect(status.get('input').attributes('disabled')).toBeDefined();
        expect(wrapper.get('[role=status]').text()).toContain('Ähnliche Patienten werden gesucht …');
        expect(wrapper.findAll('article')).toHaveLength(0);
        release();
        await flushPromises();
        api.search.mockRejectedValueOnce({ status: 500 });

        status.getComponent({ name: 'VCFormSelect' }).vm.$emit('update:modelValue', sample.descriptor.labels.at(-1)!.id);
        await flushPromises();
        expect(wrapper.text()).toContain('Die Suche konnte nicht ausgeführt werden.');
        expect(wrapper.text()).not.toContain('HTTP');

        const retry = wrapper.findAll('button').find((b) => b.text() === 'Erneut suchen')!;

        await retry.trigger('click');
        await flushPromises();
        expect(api.search).toHaveBeenCalledTimes(3);
        wrapper.unmount();
    });
    it('should display the SCORE sort sentence without a null legend', async () => {
        const { api, cfg } = apiFor(sample);

        cfg.metrics[0].presets.forEach((preset) => {
            preset.sortMode = 'SCORE';
        });
        api.search.mockResolvedValue({ ...sample.result, labelLegend: null });
        api.getIndexPatient.mockResolvedValue({ ...sample.view, labelLegend: null });

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: sample.view.patientId,
        });

        await flushPromises();

        await flushPromises();

        const sentence = 'Sortiert nach dem gewichteten Wert. Die Einstufung folgt festen Regeln und ändert sich mit der Gewichtung nicht.';

        expect(wrapper.text()).toContain(sentence);
        expect(wrapper.text()).not.toContain('Einstufung (');
        wrapper.unmount();
    });
    it('should expose the legend disclosure state and exactly one settings group', async () => {
        vi.stubGlobal('ResizeObserver', class {
            constructor(private callback : () => void) {}
            observe() {
                this.callback();
            }
            disconnect() {}
        });
        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200);
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(20);

        const { api } = apiFor(cases[0]);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: cases[0].view.patientId,
        });

        await flushPromises();

        const toggle = wrapper.findAll('button').find((button) => button.text() === 'Legende')!;
        const legend = wrapper.get(`[id="${toggle.attributes('aria-controls')}"]`);

        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(legend.attributes('style')).toContain('display: none');
        expect(legend.text()).toContain('Einstufung (');
        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(legend.attributes('style') ?? '').not.toContain('display: none');

        const group = wrapper.get('[role=group][aria-labelledby]');

        const heading = wrapper.get(`[id="${group.attributes('aria-labelledby')}"]`);

        expect(wrapper.findAll('[role=group][aria-labelledby]')).toHaveLength(1);
        expect(heading.element.tagName).toBe('H2');
        expect(heading.text()).toMatch(/^Suchprofil/);
        expect(wrapper.findAll('[aria-label=Einstellungen]')).toHaveLength(0);
        expect(wrapper.findAll('button').filter((button) => button.text().startsWith('Profil anpassen'))).toHaveLength(0);
        expect(wrapper.get('article').text()).toContain('Rang 1');
        vi.unstubAllGlobals();
    });
    it.each([true, false])('should place the missing-data hint without weights with controls %s', async (controls) => {
        const fixture = cases[3];
        const {
            api,
            cfg,
            view,
            result,
        } = apiFor(fixture);
        const descriptor = cfg.metrics.find((metric) => metric.id === fixture.descriptor.id)!;

        if (!controls) {
            descriptor.parameters = [];
            cfg.filters = [];
        }

        view.queryAssessable = Object.fromEntries(descriptor.modalities.map((modality) => [modality.id, false]));
        result.queryAssessable = view.queryAssessable;

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: cfg.useCase,
            patientId: view.patientId,
        });

        await flushPromises();

        const hint = `Ohne Vergleichsgrundlage beim Indexpatienten: ${descriptor.modalities.map((modality) => modality.label).join(', ')}`;

        expect(wrapper.text()).toContain(hint);

        const panel = wrapper.findComponent(DSimilarityParameterPanel);

        if (controls) {
            expect(panel.text()).toContain(hint);
        } else {
            expect(panel.text()).not.toContain(hint);
        }
    });

    it.each([
        [8, 10, true],
        [8, 8, false],
        [7, 10, false],
    ])('should offer more cases only at the requested limit with more minimum-label matches: %s %s', async (returned, hits, more) => {
        const fixture = cases[4];
        const {
            api,
            cfg,
            result,
        } = apiFor(fixture);
        const descriptor = cfg.metrics.find((metric) => metric.id === fixture.descriptor.id)!;

        cfg.limits.defaultLimit = 8;
        result.counts.returned = returned;
        result.counts.eligible = 20;
        result.counts.byLabel = Object.fromEntries(descriptor.labels.map((label) => [label.id, label.rank >= descriptor.hitMinRank ? hits : 0]));

        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: cfg.useCase,
            patientId: fixture.view.patientId,
        });

        await flushPromises();
        expect(wrapper.text().includes('Mehr Fälle über „Anzahl“.')).toBe(more);
    });
    it('should omit the preset separator when no preset is available and preserve the status control names', async () => {
        const fixture = cases[0];
        const { api } = apiFor(fixture);
        let store! : SimilarityWorkspaceStore;
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'MTB',
            patientId: fixture.view.patientId,
        }, {}, {
            onApp: (app) => {
                store = useSimilarityWorkspaceStore(undefined, app);
            },
        });

        await flushPromises();
        store.config = {
            ...store.config!,
            metrics: store.config!.metrics.map((metric) => ({ ...metric, presets: [] })),
        };
        await flushPromises();

        const toggle = wrapper.get('h2[id] button');

        expect(toggle.text()).toBe('Suchprofil');
        expect(toggle.find('span').exists()).toBe(false);
        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(wrapper.get('[role=combobox][aria-label=Mindestübereinstimmung]').attributes('aria-label')).toBe('Mindestübereinstimmung');
        expect(wrapper.get('input[aria-label=Anzahl]').attributes('aria-label')).toBe('Anzahl');

        for (const name of ['Mindestübereinstimmung', 'Anzahl']) {
            const control = wrapper.get(`[aria-label="${name}"]`);
            const label = wrapper.get(`[id="${control.attributes('aria-labelledby')}"]`);

            expect(label.text()).toBe(name);
        }
    });

    it.each(cases)('should show preset replacement feedback in the search hints and announce it once for $name', async (fixture) => {
        const feature = fixture.view.queryFeatures.find((item) => item.settable);

        if (!feature || !fixture.descriptor.featureStates.states.length) {
            return;
        }

        const { api } = apiFor(fixture);
        const { wrapper, pinia } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: fixture.config.useCase,
            patientId: fixture.view.patientId,
        });

        await flushPromises();

        const store = injectSimilarityWorkspaceStore(wrapper.vm.$.appContext.app)(pinia);

        for (const preset of fixture.descriptor.presets) {
            await store.setFeatureState(feature.id, fixture.descriptor.featureStates.states[0]);
            await store.setPreset(preset.id);
            await flushPromises();
            expect(store.message).toContain('Ihre Festlegungen zu Merkmalen wurden durch die Vorgabe');

            const hints = wrapper.get('[aria-label="Hinweise zur Suche"]');

            expect(hints.text()).toBe(store.message);

            const announcements = wrapper.findAll('[aria-live=polite]').filter((region) => region.text().includes(store.message));

            expect(announcements).toHaveLength(1);
            expect(announcements[0].text().split(store.message)).toHaveLength(2);
            expect(wrapper.find('[role=alert]').exists()).toBe(false);
        }
    });
});

describe('DSimilarityWorkspace review round 2026-12-10', () => {
    const rd = cases[1];

    it('should start with the preset from the page and report preset changes for the address', async () => {
        const { api } = apiFor(rd);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'RD',
            patientId: rd.view.patientId,
            preset: 'diagnose_me',
        });

        await flushPromises();
        await flushPromises();

        expect(api.search.mock.calls[0][0].preset).toBe('DIAGNOSE_ME');
        expect(wrapper.emitted('update:preset')).toBeUndefined();

        await wrapper.getComponent(DSimilarityPresetPicker).vm.$emit('update:value', 'MATCHMAKING');
        await flushPromises();
        expect(wrapper.emitted('update:preset')).toEqual([['MATCHMAKING']]);

        await wrapper.setProps({ preset: 'matchmaking' });
        await wrapper.setProps({ preset: 'DIAGNOSE_ME' });
        await flushPromises();
        expect(api.search.mock.calls.at(-1)![0].preset).toBe('DIAGNOSE_ME');
    });

    it('should report the default preset when the address names none', async () => {
        const { api } = apiFor(rd);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api, 
            useCase: 'RD', 
            patientId: rd.view.patientId, 
        });

        await flushPromises();
        await flushPromises();
        expect(wrapper.emitted('update:preset')).toEqual([[rd.view.defaultPreset]]);
    });

    it('should name the similarity measure in the profile summary and explain it in the legend', async () => {
        const { api } = apiFor(rd);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'RD',
            patientId: rd.view.patientId,
        });

        await flushPromises();
        await flushPromises();
        expect(wrapper.get('[data-testid=similarity-measure]').text().replace(/\s+/g, ' ')).toBe('Maß: Standard (DIP)');
        expect(wrapper.get('[data-testid=similarity-measure-legend]').text()).toContain('Die Einstufung hängt nicht vom Maß ab.');

        await wrapper.getComponent(DSimilarityParameterPanel).vm.$emit('update:parameter', 'measure', 'GOWER');
        await flushPromises();
        expect(wrapper.get('[data-testid=similarity-measure]').text().replace(/\s+/g, ' ')).toBe('Maß: Gower');
        expect(wrapper.get('[data-testid=similarity-measure-legend]').text()).toContain('Angaben fehlen, zählen nicht mit');
    });

    it('should say in one line what Matchmaking restricts the search to', async () => {
        const { api } = apiFor(rd);
        const { wrapper } = mountComponent(DSimilarityWorkspace, {
            api,
            useCase: 'RD',
            patientId: rd.view.patientId,
            preset: 'MATCHMAKING',
        });

        await flushPromises();
        await flushPromises();
        expect(wrapper.get('[data-testid=similarity-restriction]').text().replace(/\s+/g, ' '))
            .toBe('Nur: Fälle mit offener Diagnose; Fälle mit gemeinsamem Gen');

        const note = wrapper.get('[data-testid=similarity-eligible-note]');

        expect(note.text()).toBe('„vergleichbar“: erfüllt die Einschränkung (Fälle mit offener Diagnose; Fälle mit gemeinsamem Gen)');
        expect(note.attributes('title')).toContain('Nur Fälle mit gemeinsamem Gen: Nur Vergleichsfälle mit mindestens einem gemeinsamen Gen');

        await wrapper.getComponent(DSimilarityPresetPicker).vm.$emit('update:value', 'BALANCED');
        await flushPromises();
        expect(wrapper.find('[data-testid=similarity-restriction]').exists()).toBe(false);
        expect(wrapper.find('[data-testid=similarity-eligible-note]').exists()).toBe(false);
    });

    it('should hide an empty warnings strip, hand the hit threshold to the overview and link rows to the patient', async () => {
        const {
            api, 
            result, 
            view, 
        } = apiFor(rd);

        result.warnings = [];
        view.warnings = [];

        const overview = vi.fn(() => h('p', 'Übersicht'));
        const host = defineComponent({
            setup: () => () => h(DSimilarityWorkspace, {
                api, 
                useCase: 'RD', 
                patientId: rd.view.patientId, 
            }, { overview }), 
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();
        await flushPromises();

        const strip = wrapper.get('[aria-label="Hinweise zur Suche"]').element.parentElement!;

        expect(strip.style.display).toBe('none');

        const hitLabel = rd.descriptor.labels.find((l) => l.rank === rd.descriptor.hitMinRank)!.text;

        expect(overview).toHaveBeenCalledWith(expect.objectContaining({ hitLabel }));
        expect(wrapper.get('article a[target=_blank]').attributes('href')).toBe(`/rd/patients/${encodeURIComponent(result.results[0].patientId)}`);
    });
});
