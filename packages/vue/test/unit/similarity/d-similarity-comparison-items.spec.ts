import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { Explanation } from '@dnpm-dip/http-kit';
import { mountComponent } from '../../../src/testing';
import DSimilarityComparisonItems from '../../../src/components/core/similarity/DSimilarityComparisonItems.vue';

enableAutoUnmount(afterEach);

const feature = (display : string, detail : string | null = null) => ({
    id: null,
    display,
    code: null,
    detail,
});
const match = (query : ReturnType<typeof feature> | null, candidate : ReturnType<typeof feature> | null) => ({
    query,
    candidate,
    relation: {
        code: 'same',
        text: 'Gleicher Befund',
        tone: 'EXACT' as const,
        level: null,
    },
    score: null,
    inRow: false,
    group: null,
});

describe('DSimilarityComparisonItems', () => {
    it('should initially collapse only the patient side with more than five findings', async () => {
        const explanation : Explanation = {
            matches: [...Array.from({ length: 6 }, (_, index) => match(feature(`Index ${index}`), null)), match(null, feature('Ein Vergleichsbefund'))],
            facts: [],
            notes: [],
            extra: null,
        };
        const { wrapper } = mountComponent(DSimilarityComparisonItems, { explanation });

        await flushPromises();

        const buttons = wrapper.findAll('button[aria-expanded]');

        expect(buttons.map((button) => button.text())).toEqual(['Nur beim Indexpatienten (6)', 'Nur beim Vergleichsfall (1)']);
        expect(buttons.map((button) => button.attributes('aria-expanded'))).toEqual(['false', 'true']);
        expect(wrapper.text()).not.toContain('Index 5');
        expect(wrapper.text()).toContain('Ein Vergleichsbefund');
        await buttons[0].trigger('click');
        expect(wrapper.text()).toContain('Index 5');
        expect(wrapper.text()).toContain('Ein Vergleichsbefund');
    });

    it('should pair values and details and place one-sided disclosures in their patient column', async () => {
        const explanation : Explanation = {
            matches: [match(feature('Indexbefund', 'Indexdetail'), feature('Vergleichsbefund', 'Vergleichsdetail')), match(feature('Nur Index'), null), match(null, feature('Nur Vergleich'))],
            facts: [{
                key: 'age',
                label: 'Alter',
                query: { display: '20', code: null },
                candidate: { display: '40', code: null },
                score: null,
                used: false,
                inRow: false,
                group: null,
            }],
            notes: [{
                code: 'note',
                text: 'Ein Hinweis für beide Seiten',
                tone: 'WARN',
                inRow: false,
                group: null,
            }],
            extra: null,
        };
        const { wrapper } = mountComponent(DSimilarityComparisonItems, { explanation, label: 'Molekular' });

        await flushPromises();

        const rows = wrapper.findAll('[role=row]');
        const pair = rows.find((row) => row.text().includes('Indexbefund'))!;
        const values = pair.findAll('[role=cell]');

        expect(pair.get('[role=rowheader]').text()).toBe('Molekular');
        expect(pair.element.firstElementChild?.getAttribute('role')).toBe('rowheader');
        expect(values.map((cell) => cell.text().replace(/\s+/g, ' '))).toEqual(['Indexbefund Indexdetail', 'Vergleichsbefund Vergleichsdetail', '= Gleicher Befund']);
        expect(rows.find((row) => row.text().includes('Alter'))!.findAll('[role=cell]').map((cell) => cell.text().replace(/\s+/g, ' '))).toEqual(['20 (nicht gewertet)', '40 (nicht gewertet)', '']);
        expect(rows.find((row) => row.text().includes('Ein Hinweis'))!.findAll('[role=cell]')).toHaveLength(1);

        const oneSided = rows.find((row) => row.text().includes('Nur beim Indexpatienten'))!;
        const cells = [oneSided.get('[role=rowheader]'), ...oneSided.findAll('[role=cell]')];

        expect(cells[0].text()).toBe('Molekular: ohne Gegenstück');

        expect(cells[1].text()).toContain('Nur Index');
        expect(cells[1].attributes('aria-colindex')).toBe('2');
        expect(cells[1].text()).not.toContain('Nur Vergleich');
        expect(cells[2].text()).toContain('Nur Vergleich');
        expect(cells[2].attributes('aria-colindex')).toBe('3');
        expect(cells[2].text()).not.toContain('Nur Index');
        expect(cells[1].get('button').attributes('aria-expanded')).toBe('true');
        await cells[1].get('button').trigger('click');
        expect(cells[1].get('button').attributes('aria-expanded')).toBe('false');
        expect(cells[1].text()).not.toContain('Nur Index');
        expect(cells[2].text()).toContain('Nur Vergleich');
    });

    it('should give every fact row four cells and mark only identical values as the same', async () => {
        const fact = (label : string, query : string | null, candidate : string | null) => ({
            key: label,
            label,
            query: query === null ? null : { display: query, code: null },
            candidate: candidate === null ? null : { display: candidate, code: null },
            score: null,
            used: true,
            inRow: false,
            group: 'Biomarker',
        });
        const explanation : Explanation = {
            matches: [],
            facts: [fact('TMB', 'Niedrig', 'Niedrig'), fact('MSI', 'stabil', 'instabil'), fact('HRD', null, null)],
            notes: [],
            extra: null,
        };
        const { wrapper } = mountComponent(DSimilarityComparisonItems, { explanation });

        await flushPromises();

        const rows = wrapper.findAll('[role=row]').filter((row) => row.find('[role=rowheader]').exists());

        expect(rows.map((row) => row.findAll('[role=rowheader], [role=cell]').length)).toEqual([4, 4, 4]);
        expect(rows.map((row) => row.findAll('[role=cell]').at(-1)!.text())).toEqual(['= gleich', '', '']);
    });
});
