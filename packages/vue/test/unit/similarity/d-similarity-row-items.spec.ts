import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { enableAutoUnmount, flushPromises } from '@vue/test-utils';

import { mountComponent } from '../../../src/testing';

import DSimilarityRowItems from '../../../src/components/core/similarity/DSimilarityRowItems.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityRowItems', () => {
    it('should fit chips by available width, counts overflow, and remeasures on resize', async () => {
        let resize = () => {};
        const disconnect = vi.fn();

        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: () => void) {
                resize = callback;
            }
            observe() {}
            disconnect = disconnect;
        });

        const explanation = {
            matches: [],
            facts: [],
            extra: null,
            notes: Array.from({ length: 5 }, (_, i) => ({
                code: String(i),
                text: `Vollständiger Hinweis ${i}`,
                tone: 'INFO' as const,
                inRow: true,
                group: null,
            })),
        };
        const { wrapper } = mountComponent(DSimilarityRowItems, { items: [explanation], rowItems: explanation });

        await flushPromises();

        let width = 400;

        Object.defineProperty(wrapper.element, 'clientWidth', { get: () => width });
        wrapper.findAll('[title]').filter((chip) => chip.attributes('title').startsWith('Vollständiger Hinweis')).forEach((chip) => {
            vi.spyOn(chip.element, 'getBoundingClientRect').mockReturnValue({ width: 100 } as DOMRect);
        });
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 20 } as DOMRect);
        resize();
        await flushPromises();
        expect(wrapper.text()).toContain('+1 weitere');
        expect(wrapper.get('[title="Vollständiger Hinweis 4"]').attributes('aria-hidden')).toBe('true');
        expect(wrapper.get('[title="Vollständiger Hinweis 0"]').text()).toBe('Vollständiger Hinweis 0');
        width = 440;
        resize();
        await flushPromises();
        expect(wrapper.text()).toContain('+1 weitere');
        width = 10;
        resize();
        await flushPromises();
        expect(wrapper.get('[title="Vollständiger Hinweis 0"]').attributes('aria-hidden')).toBe('true');
        expect(wrapper.text()).toContain('+5 weitere');
        width = 700;
        resize();
        await flushPromises();
        expect(wrapper.findAll('[title][aria-hidden=true]')).toHaveLength(0);
        wrapper.unmount();
        expect(disconnect).toHaveBeenCalledOnce();
        vi.unstubAllGlobals();
    });
    it('should count a partial-match chip that has no room for readable text as overflow', async () => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(160);
        vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(90);
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 70 } as DOMRect);

        const { wrapper } = mountComponent(DSimilarityRowItems, {
            items: [{
                notes: [],
                facts: [],
                matches: ['Lesbares Merkmal', 'Weiteres Merkmal', 'Letztes Merkmal'].map((display) => ({
                    display,
                    relation: null,
                    tone: 'PARTIAL',
                })),
            }],
        });

        await flushPromises();
        expect(wrapper.text()).toContain('+2 weitere');
        expect(wrapper.get('[title="≈ Lesbares Merkmal"]').attributes('aria-hidden')).toBeUndefined();
        expect(wrapper.get('[title="≈ Weiteres Merkmal"]').attributes('aria-hidden')).toBe('true');
    });

    it('should row items keep candidate and modality order, chip texts, tones and null placeholders without headings', async () => {
        const { wrapper } = mountComponent(DSimilarityRowItems, {
            items: [
                {
                    matches: [{
                        display: 'Indexmerkmal',
                        relation: 'Verwandt',
                        tone: 'PARTIAL',
                    }, {
                        display: null,
                        relation: null,
                        tone: 'NONE',
                    }],
                    facts: [{
                        label: 'Messwert',
                        query: null,
                        candidate: 'zwei',
                    }],
                    notes: [{ text: 'Gesamthinweis', tone: 'CONFLICT' }],
                },
                {
                    matches: [{
                        display: 'Modalitätsmerkmal',
                        relation: 'Identisch',
                        tone: 'EXACT',
                    }],
                    facts: [],
                    notes: [{ text: 'Weitere Notiz', tone: 'WARN' }],
                },
            ],
        });

        await flushPromises();

        const chips = wrapper.findAll('[title]').filter((chip) => chip.element !== wrapper.element);

        expect([...new Set(chips.map((chip) => chip.text()))]).toEqual([
            '≈ Indexmerkmal · Verwandt',
            '–',
            'Messwert: – / zwei',
            'Widerspruch: Gesamthinweis',
            '= Modalitätsmerkmal · Identisch',
            'Hinweis: Weitere Notiz',
        ]);
        expect(chips.map((chip) => chip.attributes('title'))).toEqual(chips.map((chip) => chip.text()));
        expect(wrapper.find('[role=heading]').exists()).toBe(false);
        wrapper.unmount();
    });
    it('should fit matches after a capped row note and keep a null row note distinct from modality notes', async () => {
        const rowItems = {
            notes: [{ text: 'Langer vollständiger Serverhinweis', tone: 'INFO' }],
            matches: [],
            facts: [],
        };
        const modality = {
            notes: [{ text: 'Modalitätshinweis', tone: 'INFO' }],
            matches: ['eins', 'zwei', 'drei'].map((display) => ({
                display,
                relation: 'gleich',
                tone: 'EXACT',
            })),
            facts: [],
        };

        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
        vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
            return this.textContent?.includes('Langer vollständiger') ? 1000 : 80;
        });
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 60 } as DOMRect);

        const { wrapper } = mountComponent(DSimilarityRowItems, { items: [rowItems, modality], rowItems });

        await flushPromises();
        expect(wrapper.get('[title="= eins · gleich"]').attributes('aria-hidden')).toBeUndefined();
        expect(wrapper.text()).toContain('+3 weitere');
        expect(wrapper.get('[title="= zwei · gleich"]').attributes('aria-hidden')).toBe('true');
        await wrapper.setProps({ items: [modality], rowItems: null });
        await flushPromises();
        expect(wrapper.find('[title="Langer vollständiger Serverhinweis"]').exists()).toBe(false);
        expect(wrapper.get('[title="Modalitätshinweis"]').text()).toBe('Modalitätshinweis');
        expect(wrapper.text().startsWith('= eins · gleich')).toBe(true);
    });
});
