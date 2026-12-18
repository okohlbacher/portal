import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { DFact } from '@dnpm-dip/vue';
import type { VueWrapper } from '@vue/test-utils';
import DSimilarityStatusBar from '../../../../vue/src/components/similarity/DSimilarityStatusBar.vue';
import MSimilarityOverview from '../../../src/runtime/components/core/similarity/MSimilarityOverview.vue';
import { mountModuleComponent } from '../../utils';
import config from '@similarity-fixtures/mtb-config.json';
import result from '@similarity-fixtures/mtb-search-result.json';
import toy from '@similarity-fixtures/mtb-search-result-toy.json';

enableAutoUnmount(afterEach);

function summaryValues(wrapper: VueWrapper) {
    return Object.fromEntries(wrapper.findAllComponents(DFact).map((fact) => [
        fact.props('label'),
        fact.text().slice(fact.props('label').length).trim(),
    ]));
}

describe('MSimilarityOverview', () => {
    it('should disclose the complete compact overview when its measured content overflows', async () => {
        let measure = () => {};

        vi.stubGlobal('ResizeObserver', class {
            constructor(callback : () => void) {
                measure = callback;
            }
            observe() {}
            disconnect() {}
        });
        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(80);
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(16);

        try {
            const { wrapper } = mountModuleComponent(MSimilarityOverview, { overview: result.overview, variant: 'compact' });

            await flushPromises();
            measure();
            await flushPromises();

            const toggle = wrapper.findAll('button').find((button) => button.text() === 'Mehr anzeigen')!;

            expect(toggle.attributes('aria-expanded')).toBe('false');
            await toggle.trigger('click');
            expect(toggle.attributes('aria-expanded')).toBe('true');
            expect(toggle.text()).toBe('Weniger anzeigen');
            expect(wrapper.text()).toContain(`Objektives Ansprechen (CR/PR): ${result.overview.responders} von ${result.overview.evaluable} auswertbaren Fällen`);
            await toggle.trigger('click');
            expect(toggle.attributes('aria-expanded')).toBe('false');
        } finally {
            vi.restoreAllMocks();
            vi.unstubAllGlobals();
        }
    });

    describe.each([['default', result], ['toy', toy]])('dataset %s', (_name, fixture) => {
        it('should map distinct counts to every label, including the response distribution', () => {
            const { wrapper } = mountModuleComponent(MSimilarityOverview, {
                overview: {
                    ...fixture.overview,
                    hits: 35,
                    withRecommendation: 30,
                    therapyStarted: 25,
                    evaluable: 20,
                    responders: 9,
                    bestResponse: {
                        CR: 2,
                        PR: 3,
                        MR: 4,
                        SD: 5,
                        PD: 6,
                    },
                },
                counts: fixture.counts,
            });

            expect(summaryValues(wrapper)).toEqual({
                Treffer: '35',
                'Mit Empfehlung': '30',
                'Therapie begonnen': '25',
                Auswertbar: '20',
                Ansprechen: '9 von 20 auswertbaren Fällen',
                CR: '2',
                PR: '3',
                MR: '4',
                SD: '5',
                PD: '6',
            });
            expect(wrapper.get('h2').text()).toBe('Bestes Ansprechen');
            expect(wrapper.get('section[aria-labelledby]').attributes('aria-labelledby')).toBe(wrapper.get('h2').attributes('id'));
            expect(wrapper.findAll('dl[role]')).toHaveLength(0);
        });

        it('should render all adapter counts and response counts', () => {
            const { wrapper } = mountModuleComponent(MSimilarityOverview, { overview: fixture.overview, counts: fixture.counts });
            const { overview } = fixture;

            if (overview.hits === 0) {
                expect(wrapper.get('[role=status]').text()).toBe('Kein Fall erreicht die Trefferschwelle.');

                return;
            }

            expect(Object.values(summaryValues(wrapper))).toEqual([
                overview.hits,
                overview.withRecommendation,
                overview.therapyStarted,
                overview.evaluable,
                overview.evaluable ? `${overview.responders} von ${overview.evaluable} auswertbaren Fällen` : overview.responders,
                ...(overview.evaluable === 0 ? [] : Object.values(overview.bestResponse)),
            ].map(String));
        });

        it('should render an empty state for zero hits', () => {
            const { wrapper } = mountModuleComponent(MSimilarityOverview, { overview: { ...fixture.overview, hits: 0 }, counts: fixture.counts });

            expect(wrapper.get('[role=status]').text()).toBe('Kein Fall erreicht die Trefferschwelle.');
            expect(wrapper.findAllComponents(DFact)).toHaveLength(0);
        });

        it('should hide a null overview and omit unavailable counts', () => {
            const counts = {
                ...fixture.counts,
                eligible: null,
                byLabel: null,
            };
            const { wrapper } = mountModuleComponent(MSimilarityOverview, { overview: null, counts });
            const status = mountModuleComponent(DSimilarityStatusBar, {
                counts,
                descriptor: config.metrics.find((metric) => metric.id === fixture.metric),
                warnings: [],
            });

            expect(wrapper.text()).toBe('');
            expect(wrapper.findAllComponents(DFact)).toHaveLength(0);
            expect(status.wrapper.text()).not.toContain('davon');
            expect(status.wrapper.text()).not.toContain('–');
        });
    });

    it.each([result.overview, {
        ...result.overview,
        bestResponse: null,
        withRecommendation: null,
        therapyStarted: null,
        evaluable: null,
        responders: null,
    }])('should preserve every full fact %#', (overview) => {
        const full = mountModuleComponent(MSimilarityOverview, { overview, counts: result.counts }).wrapper;
        const compact = mountModuleComponent(MSimilarityOverview, {
            overview,
            counts: result.counts,
            variant: 'compact',
        }).wrapper;

        expect(compact.text()).toContain(`${overview.hits} Treffer`);

        if (overview.withRecommendation !== null) {
            expect(compact.text()).toContain(`${overview.withRecommendation} mit Empfehlung`);
            expect(compact.text()).toContain(`${overview.evaluable} mit Verlaufsdaten`);
            expect(compact.text()).toContain(`Objektives Ansprechen (CR/PR): ${overview.responders} von ${overview.evaluable} auswertbaren Fällen`);
        } else {
            expect(compact.text()).not.toContain('–');
        }

        expect(full.findAll('dl[role]')).toHaveLength(0);
    });

    it('should not report a response distribution when no case has follow-up data', () => {
        const overview = {
            ...result.overview,
            hits: 42,
            withRecommendation: 42,
            therapyStarted: 0,
            evaluable: 0,
            responders: 0,
            bestResponse: {
                CR: 0,
                PR: 0,
                MR: 0,
                SD: 0,
                PD: 0,
            },
        };
        const compact = mountModuleComponent(MSimilarityOverview, {
            overview, 
            hitLabel: 'mittel', 
            variant: 'compact', 
        }).wrapper;
        const full = mountModuleComponent(MSimilarityOverview, { overview }).wrapper;

        expect(compact.text()).toContain('42 Treffer (Übereinstimmung ab mittel): 42 mit Empfehlung · 0 mit begonnener Therapie');
        expect(compact.text()).toContain('Keine Verlaufsdaten: Ansprechen nicht auswertbar.');
        expect(compact.text()).not.toContain('Bestes Ansprechen');
        expect(compact.text()).not.toContain('CR 0');
        expect(compact.text()).not.toContain('(CR/PR): 0');
        expect(summaryValues(full).Ansprechen).toBe('nicht auswertbar (keine Verlaufsdaten)');
        expect(full.find('h2').exists()).toBe(false);
    });

    it('should format counts for German readers and name the hit threshold when nothing reaches it', () => {
        const overview = {
            ...result.overview,
            hits: 1556,
            withRecommendation: 1368,
        };
        const compact = mountModuleComponent(MSimilarityOverview, { overview, variant: 'compact' }).wrapper;
        const empty = mountModuleComponent(MSimilarityOverview, { overview: { ...overview, hits: 0 }, hitLabel: 'mittel' }).wrapper;

        expect(compact.text()).toContain('1.556 Treffer');
        expect(compact.text()).toContain('1.368 mit Empfehlung');
        expect(empty.get('[role=status]').text()).toBe('Kein Treffer (Übereinstimmung ab mittel); die Liste zeigt schwächere Übereinstimmungen.');
    });
});
