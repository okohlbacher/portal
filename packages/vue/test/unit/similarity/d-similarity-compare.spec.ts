import { shortId } from '@dnpm-dip/kit';
import { config, enableAutoUnmount, flushPromises } from '@vue/test-utils';
import type { Comparison } from '../../../src/stores/similarity-workspace/types';
/* eslint-disable vue/one-component-per-file */
import DSimilarityCompare from '../../../src/components/core/similarity/DSimilarityCompare.vue';

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import {
    type PropType,
    defineComponent,
    h,
} from 'vue';

import {
    type Row,
} from '@dnpm-dip/http-kit';

import {
    injectSimilarityRegistry,
} from '../../../src/components/core/similarity';

import { mountComponent } from '../../../src/testing';

import {
    cases,
    comparisonFor,
} from './helpers';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityCompare', () => {
    it.each(cases)('should expose table columns and section contributions for $name', async (fixture) => {
        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            patient: fixture.view.patient,
            comparison: comparisonFor(fixture),
        });

        await flushPromises();

        const table = wrapper.get('[role=table][aria-label=Patientenvergleich]');

        expect(table.findAll('[role=columnheader]').map((cell) => cell.text()).filter(Boolean)).toEqual(['Bereich', 'Indexpatient', 'Vergleichsfall', 'Beziehung']);

        for (const section of fixture.explained.row.modalities) {
            const heading = table.findAll('h3').find((node) => node.text() === fixture.descriptor.modalities.find((m) => m.id === section.modality)?.label)!;
            const text = heading.element.closest('[role=row]')!.textContent!;

            if (fixture.descriptor.aggregation.kind === 'WEIGHTED_SUM' && (section.w ?? section.step ?? 0) === 0) {
                expect(text).toContain('nicht gewichtet');
            } else if (!section.assessable) {
                expect(text).toContain('nicht vergleichbar: fehlende Angaben bei einem der beiden Patienten oder Kriterium nicht anwendbar');
            } else if (section.contribution !== null) {
                expect(text).toContain(`Beitrag zur Reihenfolge ${section.contribution.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
            }
        }

        await wrapper.get('button[aria-label="Schließen"]').trigger('click');
        expect(wrapper.emitted('close')).toHaveLength(1);
    });

    it.each(cases)('should keep named table headers and valid children in every state for $name', async (fixture) => {
        const ready = comparisonFor(fixture);
        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            patient: fixture.view.patient,
            comparison: ready,
        });

        for (const status of ['loading', 'ready', 'error', 'stale'] as const) {
            await wrapper.setProps({ comparison: { ...ready, status } });
            await flushPromises();

            const region = wrapper.get('[role=region][aria-label="Vergleich im Detail"]');

            expect(region.attributes('tabindex')).toBe('0');

            if (!document.body.contains(region.element)) {
                document.body.append(wrapper.element.parentElement ?? wrapper.element);
            }

            (region.element as HTMLElement).focus();
            expect(document.activeElement).toBe(region.element);

            for (const table of wrapper.findAll('[role=table]')) {
                for (const child of table.element.children) {
                    expect(['row', 'rowgroup']).toContain(child.getAttribute('role'));
                }

                for (const group of table.findAll('[role=rowgroup]')) {
                    expect(group.element.children.length).toBeGreaterThan(0);

                    for (const row of group.element.children) {
                        expect(row.getAttribute('role')).toBe('row');
                    }
                }

                for (const header of table.findAll('[role=columnheader]')) {
                    expect(header.text().length).toBeGreaterThan(0);
                }
            }

            expect(wrapper.get('[role=table][aria-label=Patientenvergleich]').attributes('aria-busy'))
                .toBe(status === 'loading' ? 'true' : undefined);
        }
    });

    it('should disclose all classification items after initially showing three', async () => {
        const fixture = cases.find((c) => c.name === 'unseen-empty')!;
        const row = structuredClone(fixture.explained.row);

        row.explanation = {
            matches: [],
            facts: [],
            extra: null,
            notes: Array.from({ length: 25 }, (_, i) => ({
                code: String(i),
                text: `Einstufungsgrund ${i + 1}.`,
                tone: 'INFO' as const,
                inRow: false,
                group: null,
            })),
        };

        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            patient: fixture.view.patient,
            comparison: comparisonFor(fixture, row),
        });

        await flushPromises();
        expect(wrapper.text()).toContain('Einstufungsgrund 3.');
        expect(wrapper.text()).not.toContain('Einstufungsgrund 4.');

        const toggle = wrapper.findAll('button').find((button) => button.text() === 'Alle 25 anzeigen')!;

        expect(toggle.attributes('aria-expanded')).toBe('false');
        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(wrapper.text()).toContain('Einstufungsgrund 25.');
        await toggle.trigger('click');
        expect(wrapper.text()).not.toContain('Einstufungsgrund 4.');
    });

    it('should put comparison errors and their retry action in one alert', async () => {
        const fixture = cases[0];
        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            patient: fixture.view.patient,
            comparison: {
                ...comparisonFor(fixture),
                status: 'error',
                explained: null,
                errorTitle: 'Vergleich vorübergehend nicht verfügbar',
                message: 'Vergleich nicht erreichbar',
            },
        });

        await flushPromises();
        expect(wrapper.get('[role=alert]').text()).toContain('Vergleich nicht erreichbar');
        expect(wrapper.get('[role=alert]').text()).toContain('Vergleich vorübergehend nicht verfügbar');
        await wrapper.get('[role=alert] button').trigger('click');
        expect(wrapper.emitted('retry')).toHaveLength(1);
        expect(wrapper.get('[role=alert] button').text()).toBe('Erneut versuchen');
    });

    const stale = 'Die Daten haben sich seit der Suche geändert. Bitte neu suchen.';

    it('should focus the portalled dialog and hide the background until it closes', async () => {
        const fixture = cases[0];
        const trigger = document.createElement('button');

        trigger.textContent = 'Vergleichen';
        document.body.append(trigger);
        trigger.focus();

        const { stubs } = config.global;

        config.global.stubs = { ...stubs, VCModalContent: false };

        try {
            const { wrapper } = mountComponent(DSimilarityCompare, {
                descriptor: fixture.descriptor,
                patient: fixture.view.patient,
                comparison: comparisonFor(fixture),
            });

            await flushPromises();

            const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;

            const code = shortId(comparisonFor(fixture).row.patientId);

            expect(dialog.getAttribute('aria-label')).toBe(`Vergleich mit ${code}`);
            expect(dialog.contains(document.activeElement)).toBe(true);
            expect(document.activeElement?.tagName).toBe('H2');
            expect(document.activeElement?.textContent?.replace(/\s+/g, ' ').trim()).toBe(`Vergleich mit ${code}`);
            expect(trigger.getAttribute('aria-hidden')).toBe('true');
            dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await flushPromises();
            expect(wrapper.emitted('close')).toHaveLength(1);
            wrapper.unmount();
            await flushPromises();
            expect(document.body.querySelector('[role="dialog"]')).toBeNull();
            expect(trigger.hasAttribute('aria-hidden')).toBe(false);
        } finally {
            config.global.stubs = stubs;
        }
    });

    describe.each(cases)('DSimilarityCompare', (fixture) => {
        it.each(['loading', 'ready', 'stale', 'error'] as const)('should emit close on Escape while %s', async (status) => {
            const list = document.createElement('section');

            list.setAttribute('aria-label', 'Ähnliche Patienten');
            list.tabIndex = -1;

            const trigger = document.createElement('button');

            document.body.append(list, trigger);
            trigger.focus();

            const { wrapper } = mountComponent(DSimilarityCompare, {
                descriptor: fixture.descriptor,
                patient: fixture.view.patient,
                comparison: {
                    ...comparisonFor(fixture),
                    status,
                    message: status === 'stale' ? stale : '',
                },
            });

            await flushPromises();

            const root = wrapper.element;

            document.body.append(root.parentElement ?? root);
            trigger.remove();

            if (wrapper.element.parentElement !== document.body) {
                document.body.append(wrapper.element.parentElement ?? wrapper.element);
            }

            await wrapper.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
            expect(wrapper.emitted('close')).toHaveLength(1);
            wrapper.unmount();

            list.remove();
            root.remove();
        });
        it('should pass the explained row to a registered renderer', async () => {
            const explained = fixture.explained.row;
            const renderer = defineComponent({ props: { row: { type: Object as PropType<Row>, required: true } }, setup: (props) => () => h('p', props.row.patientId) });
            const { wrapper } = mountComponent(DSimilarityCompare, {
                descriptor: fixture.descriptor,
                patient: fixture.view.patient,
                comparison: comparisonFor(fixture),
            }, {}, {
                onApp(app) {
                    injectSimilarityRegistry(app).renderers.register({
                        metricId: fixture.descriptor.id,
                        version: '*',
                        modality: '*',
                    }, renderer);
                },
            });

            await flushPromises();

            expect(wrapper.findComponent(renderer).props('row')).toEqual(explained);
            wrapper.unmount();
        });
    });
});

describe('DSimilarityCompare', () => {
    const emptyExplanation = {
        matches: [],
        facts: [],
        notes: [],
        extra: null,
    };

    describe.each(cases)('DSimilarityCompare', (fixture) => {
        const {
            descriptor,
            view,

        } = fixture;

        it('should order explanation sections and close on Escape', async () => {
            const row = structuredClone(fixture.explained.row);

            row.explanation = {
                ...emptyExplanation,
                notes: [{
                    code: 'x',
                    text: 'Gesamthinweis',
                    tone: 'CONFLICT',
                    inRow: false,
                    group: null,
                }],
            };
            row.modalities.forEach((m, i) => {
                m.order = row.modalities.length - i;
            });

            const focus = document.createElement('button');

            document.body.append(focus);
            focus.focus();

            const { wrapper } = mountComponent(DSimilarityCompare, {
                descriptor,
                comparison: comparisonFor(fixture, row),
                patient: view.patient,
            });

            await flushPromises();

            expect(wrapper.findAll('h3')[0].text()).toBe('Einstufung');
            expect(wrapper.text()).toContain('Widerspruch: Gesamthinweis');
            expect(wrapper.findAll('h3').map((w) => w.text()).filter((text) => descriptor.modalities.some((m) => m.label === text))).toEqual([...descriptor.modalities].reverse().map((m) => m.label));
            row.modalities.forEach((m) => {
                m.order = 1;
            });
            await wrapper.setProps({ comparison: comparisonFor(fixture, structuredClone(row)) });
            expect(wrapper.findAll('h3').map((w) => w.text()).filter((text) => descriptor.modalities.some((m) => m.label === text))).toEqual(descriptor.modalities.map((m) => m.label));

            if (wrapper.element.parentElement !== document.body) {
                document.body.append(wrapper.element.parentElement ?? wrapper.element);
            }

            await wrapper.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
            expect(wrapper.emitted('close')).toHaveLength(1);
            wrapper.unmount();
            focus.remove();
        });
    });
});

describe('DSimilarityCompare', () => {
    const fixture = cases[0];

    it('should ensure a custom renderer leaves the other modality generic in the same dialog', async () => {
        const row = structuredClone(fixture.explained.row);
        const custom = defineComponent({ setup: () => () => h('p', 'Spezialansicht') });

        row.modalities[0].explanation.notes = [{
            code: 'a',
            text: 'Erste generisch',
            tone: 'INFO',
            inRow: false,
            group: null,
        }];
        row.modalities[1].explanation.notes = [{
            code: 'b',
            text: 'Zweite generisch',
            tone: 'INFO',
            inRow: false,
            group: null,
        }];

        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            comparison: comparisonFor(fixture, row),
            patient: fixture.view.patient,
        }, {}, {
            onApp: (app) => {
                injectSimilarityRegistry(app).renderers.register({
                    metricId: fixture.descriptor.id,
                    version: fixture.descriptor.version,
                    modality: row.modalities[0].modality,
                }, custom);
            },
        });

        await flushPromises();

        expect(wrapper.text()).toContain('Spezialansicht');
        expect(wrapper.text()).not.toContain('Erste generisch');
        expect(wrapper.text()).toContain('Zweite generisch');
        wrapper.unmount();
    });
});

describe('DSimilarityCompare', () => {
    it('should show candidate classification before patient summaries after loading', async () => {
        const fixture = cases.find((c) => c.name === 'unseen-empty')!;
        const ready = comparisonFor(fixture);
        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            comparison: {
                ...ready,
                status: 'loading',
                explained: null,
            },
            patient: fixture.view.patient,
        });

        await flushPromises();

        expect(wrapper.text()).toContain('Vergleich wird geladen …');
        await wrapper.setProps({ comparison: ready });
        expect(wrapper.findAll('h3')[0].text()).toBe('Einstufung');
        expect(wrapper.text()).toContain(`Rang ${ready.row.rank} · ${fixture.descriptor.aggregation.kind === 'WEIGHTED_SUM' ? 'Gewichteter Wert' : 'Ähnlichkeitswert'}`);
        wrapper.unmount();
    });

    it('should name both short codes in the title and open the candidate in a new tab', async () => {
        const fixture = cases[0];
        const comparison = comparisonFor(fixture);
        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            comparison,
            patient: fixture.view.patient,
            useCase: 'RD',
            indexPatientId: 'index-pseudonym',
        });

        await flushPromises();

        const index = shortId('index-pseudonym');
        const candidate = shortId(comparison.row.patientId);
        const title = wrapper.get('h2');

        expect(title.text().replace(/\s+/g, ' ')).toContain(`Vergleich ${index}`);
        expect(title.text()).toContain(candidate);
        expect(title.get('[aria-hidden=true]').text()).toBe('↔');
        expect(title.get('.sr-only').text()).toBe('mit');

        const link = wrapper.findAll('a').find((node) => node.text().startsWith('Patient öffnen'))!;

        expect(link.attributes('href')).toBe(`/rd/patients/${encodeURIComponent(comparison.row.patientId)}`);
        expect(link.attributes('target')).toBe('_blank');
        expect(link.attributes('rel')).toBe('noopener');
        expect(link.text()).toContain(candidate);
        expect(wrapper.text()).toContain('Übereinstimmung');
    });
});

describe.each(cases)('DSimilarityCompare', (fixture) => {
    const stale = 'Die Daten haben sich seit der Suche geändert. Bitte neu suchen.';

    it('should show summaries immediately and keep one live region outside the busy area', async () => {
        vi.useFakeTimers();

        const comparison = comparisonFor(fixture);
        const host = defineComponent({
            props: { comparison: { type: Object as PropType<Comparison>, required: true } },
            setup: (props) => () => h(DSimilarityCompare, {
                descriptor: fixture.descriptor,
                patient: fixture.view.patient,
                comparison: props.comparison,
            }, { patient: () => h('p', 'Index summary'), summary: () => h('p', 'Candidate summary') }),
        });
        const { wrapper } = mountComponent(host, {
            comparison: {
                ...comparison,
                status: 'loading',
                explained: null,
            },
        });

        await flushPromises();

        const live = wrapper.get('[role=status]');

        expect(live.text()).toBe('');
        expect(wrapper.text()).toContain('Index summary');
        expect(wrapper.text()).toContain('Candidate summary');
        expect(wrapper.get('[aria-busy]').attributes('aria-busy')).toBe('true');
        expect(live.element.closest('[aria-busy]')).toBeNull();
        expect(wrapper.get('[aria-busy] [aria-hidden=true]').text()).toBe('Vergleich wird geladen …');
        expect(wrapper.findAll('[role=status]')).toHaveLength(1);
        await flushPromises();
        await vi.advanceTimersByTimeAsync(99);
        expect(live.text()).toBe('');
        await vi.advanceTimersByTimeAsync(1);
        expect(live.text()).toBe('Vergleich wird geladen …');
        await wrapper.setProps({ comparison });
        await flushPromises();
        expect(wrapper.get('[role=status]').element).toBe(live.element);
        expect(live.text()).toBe('Vergleich geladen');
        expect(wrapper.find('[aria-busy]').exists()).toBe(false);

        for (const [status, message] of [['error', 'Der Vergleich konnte nicht geladen werden.'], ['stale', stale]] as const) {
            await wrapper.setProps({
                comparison: {
                    ...comparison,
                    status,
                    message,
                    explained: null,
                },
            });
            await flushPromises();
            expect(wrapper.findAll('[role=status]')).toHaveLength(1);
            expect(wrapper.get('[role=status]').element).toBe(live.element);
            expect(live.text()).toBe(message);
        }

        wrapper.unmount();
    });
    it('should compare the first three candidate matches in separate cells before disclosure', async () => {
        const fixture = cases.find((c) => c.name === 'unseen-empty')!;
        const row = structuredClone(fixture.explained.row);

        row.explanation = {
            matches: Array.from({ length: 25 }, (_, index) => ({
                query: {
                    display: `Indexmerkmal ${index}`,
                    code: null,
                    system: null,
                    detail: null,
                },
                candidate: {
                    display: `Fallmerkmal ${index}`,
                    code: null,
                    system: null,
                    detail: null,
                },
                relation: {
                    tone: 'EXACT',
                    text: 'gleiche Angabe',
                    level: null,
                },
                group: null,
                score: null,
            })),
            facts: [],
            notes: [],
            extra: null,
        };

        const { wrapper } = mountComponent(DSimilarityCompare, {
            descriptor: fixture.descriptor,
            patient: fixture.view.patient,
            comparison: comparisonFor(fixture, row),
        });

        await flushPromises();
        expect(wrapper.get('[role=table][aria-label=Einstufung]').findAll('[role=row]').filter((item) => item.text().includes('gleiche Angabe'))).toHaveLength(3);
        expect(wrapper.text()).toContain('Indexmerkmal 2');
        expect(wrapper.text()).not.toContain('Indexmerkmal 3');
        expect(wrapper.text()).not.toContain('Indexmerkmal 0 / Fallmerkmal 0');
        expect(wrapper.findAll('button').some((button) => button.text() === 'Alle 25 anzeigen')).toBe(true);
    });
});
