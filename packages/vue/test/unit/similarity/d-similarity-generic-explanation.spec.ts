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

import DSimilarityGenericExplanation from '../../../src/components/core/similarity/DSimilarityGenericExplanation.vue';

import DSimilarityResultRow from '../../../src/components/core/similarity/DSimilarityResultRow.vue';

import { toCompactRow } from '@similarity-test-utils';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityGenericExplanation', () => {
    it('should render informational notes without an unsupported Unicode marker', async () => {
        const { wrapper } = mountComponent(DSimilarityGenericExplanation, {
            explanation: {
                matches: [],
                facts: [],
                extra: null,
                notes: [{
                    code: 'note',
                    text: 'Entität passt (gleicher Code oder gleicher Dreisteller).',
                    tone: 'INFO',
                    inRow: false,
                    group: null,
                }],
            },
        });

        await flushPromises();

        expect(wrapper.get('[data-tone=INFO]').text()).toBe('Entität passt (gleicher Code oder gleicher Dreisteller).');
        wrapper.unmount();
    });
    it('should keep matched pairs first and separate one-sided items in response order', async () => {
        const feature = (display: string) => ({
            display,
            code: null,
            id: null,
            detail: null,
        });
        const match = (query: ReturnType<typeof feature> | null, candidate: ReturnType<typeof feature> | null) => ({
            query,
            candidate,
            relation: null,
            score: null,
            inRow: false,
            group: 'Shared group',
        });
        const { wrapper } = mountComponent(DSimilarityGenericExplanation, {
            explanation: {
                matches: [match(null, feature('Zuerst')), match(feature('Paar A'), feature('Paar B')), match(feature('Danach'), null), match(feature('Paar C'), feature('Paar D'))],
                facts: [],
                notes: [{
                    code: 'note',
                    text: 'Notiz nach den Matches',
                    tone: 'INFO',
                    inRow: false,
                    group: null,
                }],
                extra: null,
            },
        });

        await flushPromises();

        const disclosures = wrapper.findAll('button[aria-expanded]');

        expect(disclosures).toHaveLength(2);
        expect(disclosures.every((d) => d.attributes('aria-expanded') === 'true')).toBe(true);
        expect(disclosures.map((d) => d.text())).toEqual(['Nur beim Indexpatienten (1)', 'Nur beim Vergleichsfall (1)']);
        expect(wrapper.text()).toContain('Danach');
        expect(wrapper.text()).toContain('Zuerst');
        await disclosures[0].trigger('click');
        expect(disclosures[0].attributes('aria-expanded')).toBe('false');
        expect(wrapper.text()).not.toContain('Danach');
        expect(wrapper.findAll('[data-tone]').map((el) => el.text())).toEqual(['Paar A / Paar B', 'Paar C / Paar D', 'Notiz nach den Matches']);
        wrapper.unmount();
    });
});

describe('DSimilarityGenericExplanation', () => {
    const fixture = cases[0];

    it('should show explanation details and restrict the result row line to the supplied row items', async () => {
        const explanation = {
            matches: [
                {
                    query: {
                        id: null,
                        display: 'Indexmerkmal',
                        code: 'Q',
                        detail: null,
                    },
                    candidate: {
                        id: null,
                        display: 'Fallmerkmal',
                        code: 'C',
                        detail: null,
                    },
                    relation: {
                        code: 'X',
                        text: 'Verwandt',
                        tone: 'PARTIAL',
                        level: 2,
                    },
                    score: 0.1254,
                    inRow: true,
                    group: null,
                },
                {
                    query: null,
                    candidate: {
                        id: null,
                        display: 'Verborgener Match',
                        code: null,
                        detail: null,
                    },
                    relation: null,
                    score: null,
                    inRow: false,
                    group: null,
                },
            ],
            facts: [
                {
                    key: 'a',
                    label: 'Messwert',
                    query: { display: 'eins', code: '1' },
                    candidate: { display: 'zwei', code: '2' },
                    score: 0.5,
                    used: false,
                    inRow: true,
                    group: null,
                },
                {
                    key: 'b',
                    label: 'Verborgener Fakt',
                    query: null,
                    candidate: null,
                    score: null,
                    used: false,
                    inRow: false,
                    group: null,
                },
            ],
            notes: [],
            extra: null,
        };
        const { wrapper } = mountComponent(DSimilarityGenericExplanation, { explanation });

        await flushPromises();

        expect(wrapper.text()).toContain('Indexmerkmal (Q) / Fallmerkmal (C)');
        expect(wrapper.get('[data-tone=PARTIAL]').attributes('title')).toBe('Teilwert 0,13 · Vergleichsstufe 2');
        expect(wrapper.text()).not.toContain('Stufe 2');
        expect(wrapper.findAll('[title]').some((item) => item.attributes('title') === 'Teilwert 0,50')).toBe(true);
        expect(wrapper.text()).toContain('(nicht gewertet)');
        wrapper.unmount();

        const row = mountComponent(DSimilarityResultRow, {
            descriptor: fixture.descriptor,
            row: toCompactRow({ ...fixture.explained.row, explanation }),
        }).wrapper;

        await flushPromises();

        const lines = row.findAll('dl > div').filter((entry) => !entry.find('dt').exists());

        expect(lines).toHaveLength(1);

        const chips = lines[0];

        expect(chips.text()).toContain('Indexmerkmal · Verwandt');
        expect(chips.text()).toContain('Messwert: eins / zwei');
        expect(chips.text()).not.toContain('Verborgener');
        expect(chips.text()).not.toContain('Wert:');
        expect(chips.text()).not.toContain('Stufe');
        expect(chips.text()).not.toContain('(Q)');
        expect(chips.text()).not.toContain('(nicht gewertet)');
        expect(row.text()).not.toContain('Verborgener');
        row.unmount();
    });
});

describe('DSimilarityGenericExplanation', () => {
    it('should separate one-sided findings and disclose short lists and numeric details', async () => {
        const ref = {
            id: null,
            display: 'AADAT',
            code: 'AADAT',
            detail: null,
        };
        const match = {
            query: ref,
            candidate: ref,
            relation: {
                code: 'test',
                text: 'gleich',
                tone: 'EXACT',
                level: 4,
            },
            score: 0.15,
            inRow: false,
            group: null,
        };
        const { wrapper } = mountComponent(DSimilarityGenericExplanation, {
            explanation: {
                matches: [match, { ...match, query: null }, { ...match, candidate: null }],
                facts: [],
                notes: [],
                extra: null,
            },
        });

        await flushPromises();

        expect(wrapper.text()).not.toMatch(/Wert:|Stufe|AADAT \(AADAT\)|– \//);
        expect(wrapper.get('[data-tone]').attributes('title')).toBe('Teilwert 0,15 · Vergleichsstufe 4');
        expect(wrapper.findAll('button[aria-expanded]').map((s) => s.text())).toEqual(['Nur beim Indexpatienten (1)', 'Nur beim Vergleichsfall (1)']);
        expect(wrapper.findAll('button[aria-expanded]').every((d) => d.attributes('aria-expanded') === 'true')).toBe(true);
        wrapper.unmount();
    });
});
