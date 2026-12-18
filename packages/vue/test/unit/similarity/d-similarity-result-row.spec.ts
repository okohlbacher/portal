import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import DSimilarityResultRow from '../../../src/components/core/similarity/DSimilarityResultRow.vue';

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

import DSimilarityLabel from '../../../src/components/core/similarity/DSimilarityLabel.vue';
import { marker, matchText, scoreName } from '../../../src/components/core/similarity/utils';

function visible(node : { element : Element }) {
    const clone = node.element.cloneNode(true) as Element;

    clone.querySelectorAll('.sr-only').forEach((hidden) => hidden.remove());

    return clone.textContent ?? '';
}

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityResultRow', () => {
    it.each(cases)('should name each modality with a value or state for assistive technology for $name', async (fixture) => {
        const row = structuredClone(fixture.result.results[0]);
        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: fixture.descriptor, row });

        await flushPromises();

        if (fixture.descriptor.modalityScale.kind === 'NONE') {
            return;
        }

        for (const modality of fixture.descriptor.modalities) {
            const score = row.modalities.find((entry) => entry.modality === modality.id)!;
            const weighted = fixture.descriptor.aggregation.kind !== 'WEIGHTED_SUM' || (score.w ?? score.step ?? 0) > 0;
            let value = 'nicht bewertet';

            if (!score.assessable) {
                value = 'nicht vergleichbar';
            } else {
                if (score.s !== null) {
                    const digits = fixture.descriptor.modalityScale.kind === 'PERCENTILE' ? 1 : 2;

                    value = score.s.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
                }

                if (!weighted) {
                    value = `${value}, nicht gewichtet`;
                }
            }

            expect(wrapper.text()).toContain(`${modality.label}: ${value}`);
        }
    });

    describe.each(cases)('DSimilarityResultRow', (fixture) => {
        const {
            descriptor,

            result,

        } = fixture;

        it('should show labels, scores, summaries and only the row items supplied', async () => {
            const row = structuredClone(result.results[0]);
            const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor, row });

            await flushPromises();

            const label = descriptor.labels.find((l) => l.id === row.label)!;

            expect(wrapper.text()).toContain(`${label.symbol ? `${label.symbol} ` : ''}Übereinstimmung ${label.text}`);

            for (const modality of descriptor.modalities) {
                const score = row.modalities.find((entry) => entry.modality === modality.id);

                if (descriptor.modalityScale.kind !== 'NONE' && (descriptor.aggregation.kind !== 'WEIGHTED_SUM' || (score?.w ?? score?.step ?? 0) > 0)) {
                    expect(wrapper.text()).toContain(modality.label);
                }
            }

            const terms = wrapper.findAll('dl > div > dt');

            expect(terms.map((term) => term.text())).toEqual(descriptor.modalities.map((m) => m.label));

            for (const score of row.modalities) {
                const index = descriptor.modalities.findIndex((m) => m.id === score.modality);
                const detail = wrapper.findAll('dl > div > dd')[index];

                for (const note of score.rowItems.notes) {
                    expect(visible(detail)).toContain(`${marker(note.tone)}${note.text}`);
                }

                for (const match of score.rowItems.matches) {
                    expect(visible(detail)).toContain(`${marker(match.tone)}${matchText(match)}`);
                }

                for (const fact of score.rowItems.facts) {
                    expect(visible(detail)).toContain(`${fact.label}: ${fact.query ?? '–'} / ${fact.candidate ?? '–'}`);
                }
            }

            const noteText = (note : { tone : string, text : string }) => `${marker(note.tone)}${note.text}`;
            const notes = (row.rowItems?.notes ?? []).map(noteText);
            const modalityNotes = row.modalities.flatMap((score) => score.rowItems.notes.map(noteText));

            for (const note of notes.filter((text) => !modalityNotes.includes(text))) {
                expect(wrapper.get('dl').text()).not.toContain(note);
            }

            if (notes.length) {
                const toggle = wrapper.get('button[aria-expanded]');
                const reason = wrapper.get(`#${toggle.attributes('aria-controls')}`);

                expect(toggle.text()).toBe('Begründung der Einstufung');
                expect(toggle.attributes('aria-expanded')).toBe('false');
                expect(reason.attributes('style')).toContain('display: none');
                await toggle.trigger('click');
                expect(toggle.attributes('aria-expanded')).toBe('true');
                expect(reason.attributes('style') ?? '').not.toContain('display: none');
                expect(reason.text()).toBe(`Einstufung: ${notes.join(' · ')}`);
            }

            expect(wrapper.getComponent(DSimilarityLabel).attributes('title')).toBe(notes.join(' · ') || undefined);

            if (row.modalities.length && descriptor.modalityScale.kind !== 'NONE') {
                row.modalities[0].w = 1;
                row.modalities[0].step = 1;
                row.modalities[0].assessable = false;
                await wrapper.setProps({ row: structuredClone(row) });
                expect(wrapper.text()).toContain(`${descriptor.modalities[0].label}: nicht vergleichbar`);
                row.modalities[0].assessable = true;
                row.modalities[0].s = null;
                await wrapper.setProps({ row: structuredClone(row) });
                expect(wrapper.text()).toContain(`${descriptor.modalities[0].label}: nicht bewertet`);
                expect(wrapper.text()).toContain('–');
            }

            await wrapper.findAll('button').find((button) => button.text().startsWith('Vergleichen'))!.trigger('click');
            expect(wrapper.emitted('compare')).toEqual([[wrapper.props('row')]]);
            wrapper.unmount();
        });
    });
});

describe('DSimilarityResultRow', () => {
    it('should respect percentile and absent scales and preserve row item order', async () => {
        const fixture = cases[0];
        const row = structuredClone(fixture.result.results[0]);

        row.modalities[0].s = 73;
        row.modalities[0].assessable = true;
        row.modalities[0].rowItems = {
            matches: [],
            facts: [],
            notes: [
                { text: 'Zuerst', tone: 'INFO' },
                { text: 'Danach', tone: 'INFO' },
            ],
        };

        const descriptor = { ...fixture.descriptor, modalityScale: { kind: 'PERCENTILE', text: null } };
        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor, row });

        await flushPromises();

        expect(wrapper.text().indexOf('Zuerst')).toBeLessThan(wrapper.text().indexOf('Danach'));
        expect(wrapper.text()).not.toContain('Verborgen');
        expect(wrapper.text()).toContain('73,0 %');
        await wrapper.setProps({ descriptor: { ...descriptor, modalityScale: { kind: 'NONE', text: null } } });
        expect(wrapper.text()).not.toContain('73.0');
        wrapper.unmount();
    });
});

describe('DSimilarityResultRow', () => {
    const sample = cases[0];

    describe('DSimilarityResultRow', () => {
        it('should expose rank and score to assistive technology and contribution through the cell title', async () => {
            const row = structuredClone(sample.result.results[0]);

            row.S = 0.63;
            row.modalities[0].assessable = false;
            row.modalities[0].step = 1;
            row.modalities[0].w = 1;
            row.modalities[0].contribution = null;

            const { wrapper } = mountComponent(DSimilarityResultRow, { row, descriptor: sample.descriptor });

            await flushPromises();
            expect(wrapper.get('article').text()).toContain('Rang 1');
            expect(wrapper.text()).toContain(`${scoreName(sample.descriptor.aggregation.kind)} 0,63`);
            expect(wrapper.text()).toContain(`${sample.descriptor.modalities[0].label}: nicht vergleichbar`);
            expect(wrapper.text()).not.toContain('Beitrag zur Reihenfolge');
            expect(wrapper.findAll('[title]').some((node) => node.attributes('title').includes('Beitrag zur Reihenfolge –'))).toBe(false);
        });
        it('should keep a weight-off criterion visible, faded and announced as not weighted', async () => {
            const row = structuredClone(sample.result.results[0]);

            row.modalities[0].w = 0;
            row.modalities[0].step = 0;
            row.modalities[0].assessable = true;
            row.modalities[0].s = 0.7;
            row.modalities[0].contribution = 0.05;

            const { wrapper } = mountComponent(DSimilarityResultRow, { row, descriptor: sample.descriptor });

            await flushPromises();

            const { label } = sample.descriptor.modalities[0];
            const bar = wrapper.findAll('[title]').find((node) => node.attributes('title').startsWith(`${label}:`))!;

            expect(bar.attributes('title')).toBe(`${label}: 0,70, nicht gewichtet · Beitrag zur Reihenfolge 0,05`);
            expect(bar.attributes('data-weighted')).toBe('false');
            expect(bar.classes()).not.toContain('opacity-40');
            expect(bar.find('.bg-fg-muted').exists()).toBe(true);
            expect(bar.text()).toContain(`${label}: 0,70, nicht gewichtet`);
            expect(bar.text()).toContain('0,70');
            expect(wrapper.findAll('dl > div > dt').map((term) => term.text())).toContain(label);
            expect(wrapper.text()).not.toContain('Gewicht „aus“');
        });
    });
});

describe('DSimilarityResultRow', () => {
    const sample = cases[0];

    it('should keep the row notes out of the row and offer them as the title of the label', async () => {
        const row = structuredClone(sample.result.results[0]);

        row.rowItems = {
            matches: [{
                display: 'FBN1',
                relation: 'gleiches Gen',
                tone: 'PARTIAL',
            }],
            facts: [{
                label: 'Alter',
                query: '6',
                candidate: '7',
            }],
            notes: [
                { text: 'Gemeinsames Gen FBN1 (gleiches Gen)', tone: 'INFO' },
                { text: 'Phänotyp-Evidenz schwach', tone: 'WARN' },
            ],
        };
        row.modalities.forEach((score) => {
            score.rowItems = {
                matches: [],
                facts: [],
                notes: [],
            };
        });

        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: sample.descriptor, row });

        await flushPromises();

        const label = wrapper.getComponent(DSimilarityLabel);
        const line = () => wrapper.findAll('[data-row-facts]');

        expect(wrapper.get('dl').text()).not.toContain('Gemeinsames Gen FBN1');
        expect(wrapper.get('dl').text()).not.toContain('Phänotyp-Evidenz schwach');
        expect(label.attributes('title')).toBe('Gemeinsames Gen FBN1 (gleiches Gen) · Hinweis: Phänotyp-Evidenz schwach');
        expect(line()).toHaveLength(1);
        expect(visible(line()[0]).trim()).toBe('≈ FBN1 · gleiches Gen · Alter: 6 / 7');
        expect(line()[0].get('[aria-hidden=true]').text()).toBe('≈');
        expect(line()[0].text()).toContain('verwandt: FBN1');
        await wrapper.setProps({ row: { ...row, rowItems: null } });
        expect(label.attributes('title')).toBeUndefined();
        expect(line()).toHaveLength(0);
    });

    it('should list every criterion once in a single description list of the row', async () => {
        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: sample.descriptor, row: sample.result.results[0] });

        await flushPromises();

        const lists = wrapper.findAll('dl');

        expect(lists).toHaveLength(1);
        expect(lists[0].element.parentElement?.tagName).toBe('ARTICLE');
        expect(lists[0].findAll('dt').map((term) => term.text())).toEqual(sample.descriptor.modalities.map((m) => m.label));
        expect(lists[0].findAll('dd')).toHaveLength(sample.descriptor.modalities.length);
        wrapper.unmount();
    });

    it('should render criterion matches, facts, notes and missing comparability next to the criterion summary', async () => {
        const row = structuredClone(sample.result.results[0]);
        const summary = vi.fn((scope : { modality? : string }) => h('span', `Zusammenfassung ${scope.modality}`));

        row.modalities.forEach((score) => {
            score.rowItems = {
                matches: [],
                facts: [],
                notes: [],
            };
        });
        row.modalities[0].rowItems = {
            matches: [
                {
                    display: 'KRAS G12C',
                    relation: 'gleiche Variante',
                    tone: 'EXACT',
                },
                {
                    display: null,
                    relation: null,
                    tone: 'PARTIAL',
                },
            ],
            facts: [{
                label: 'Alter',
                query: '61',
                candidate: null,
            }],
            notes: [{ text: 'Wenig Daten', tone: 'WARN' }],
        };
        row.modalities[1].assessable = false;

        const host = defineComponent({ setup: () => () => h(DSimilarityResultRow, { descriptor: sample.descriptor, row }, { summary }) });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        const details = wrapper.findAll('dl > div > dd');
        const first = sample.descriptor.modalities[0];
        const second = sample.descriptor.modalities[1];

        expect(visible(details[0])).toBe(`Zusammenfassung ${first.id}= KRAS G12C≈ –Alter: 61 / –${marker('WARN')}Wenig Daten`);
        expect(details[0].text()).toBe(`Zusammenfassung ${first.id}; = gleich: KRAS G12C; ≈ verwandt: –; Alter: 61 / –; ${marker('WARN')}Wenig Daten`);
        expect(details[0].findAll('[title]').map((item) => item.attributes('title'))).toEqual(['= KRAS G12C · gleiche Variante', '≈ –']);
        expect(details[0].findAll('[aria-hidden=true]').map((glyph) => glyph.text())).toEqual(['=', '≈']);
        expect(details[1].text()).toBe(`Zusammenfassung ${second.id}`);
        expect(wrapper.text()).toContain(`${second.label}: nicht vergleichbar`);
        expect(summary).toHaveBeenCalledWith(expect.objectContaining({
            row,
            variant: 'criterion',
            modality: first.id,
            matched: ['KRAS G12C'],
        }));
        expect(summary).toHaveBeenCalledWith(expect.objectContaining({
            variant: 'criterion',
            modality: second.id,
            matched: [],
        }));
        expect(summary.mock.calls.every(([scope]) => (scope as { variant : string }).variant === 'criterion')).toBe(true);
        wrapper.unmount();
    });

    function longRow() {
        const row = structuredClone(sample.result.results[0]);

        row.modalities.forEach((score) => {
            score.rowItems = {
                matches: [],
                facts: [],
                notes: [],
            };
        });
        row.modalities[0].rowItems!.matches = ['Arachnodactyly', 'Tall stature', 'Aortic root aneurysm', 'Ectopia lentis', 'Myopia']
            .map((display) => ({
                display,
                relation: 'gleicher Term',
                tone: 'EXACT',
            }));

        return row;
    }

    it('should keep every match in the line, without a button while nothing is known to overflow', async () => {
        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: sample.descriptor, row: longRow() });

        await flushPromises();

        const details = wrapper.findAll('dl > div > dd')[0]!;

        expect(visible(details)).toBe('= Arachnodactyly= Tall stature= Aortic root aneurysm= Ectopia lentis= Myopia');
        expect(visible(details)).not.toContain('gleicher Term');
        expect(details.find('button').exists()).toBe(false);
        expect(details.get('[id$=-items]').classes()).toContain('sm:max-h-5');
    });

    it('should count the matches that do not fit on the line on a button that reveals them inline', async () => {
        // Line of 20 px: the first three items fit, the last two wrap below it.
        const tops = new Map([['Ectopia lentis', 20], ['Myopia', 20]]);

        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function clientHeight(this : HTMLElement) {
            return this.id.endsWith('-items') && this.classList.contains('sm:max-h-5') ? 20 : 0;
        });
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this : HTMLElement) {
            const top = this.hasAttribute('data-item') ? tops.get((this.textContent ?? '').replace(/^.*gleich: /, '').trim()) ?? 0 : 0;

            return {
                top, 
                bottom: top + 20, 
                left: 0, 
                right: 50, 
                width: this.hasAttribute('data-item') && !this.textContent ? 0 : 50, 
                height: 20, 
                x: 0, 
                y: top, 
                toJSON: () => ({}),
            } as DOMRect;
        });

        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: sample.descriptor, row: longRow() });

        await flushPromises();

        const details = () => wrapper.findAll('dl > div > dd')[0]!;
        const button = () => details().get('button');
        const list = () => details().get('[id$=-items]');

        expect(button().text()).toBe(`+2 weitere: alle Angaben zu ${sample.descriptor.modalities[0].label} anzeigen`);
        expect(visible(button())).toBe('+2 weitere');
        expect(button().attributes('aria-expanded')).toBe('false');
        expect(button().attributes('aria-controls')).toBe(list().attributes('id'));
        expect(details().text()).toContain('Myopia');

        await button().trigger('click');

        expect(button().attributes('aria-expanded')).toBe('true');
        expect(visible(button())).toBe('weniger');
        expect(list().classes()).not.toContain('sm:max-h-5');

        await button().trigger('click');
        await flushPromises();

        expect(visible(button())).toBe('+2 weitere');
        expect(list().classes()).toContain('sm:max-h-5');
    });

    it('should say that only general ancestor terms are shared when a phenotype score has no listed term', async () => {
        const rd = cases.find((entry) => entry.descriptor.modalities.some((m) => m.icon === 'phenotype'))!;
        const row = structuredClone(rd.result.results[0]);
        const index = rd.descriptor.modalities.findIndex((m) => m.icon === 'phenotype');
        const score = row.modalities.find((entry) => entry.modality === rd.descriptor.modalities[index]!.id)!;

        score.assessable = true;
        score.s = 0.38;
        score.rowItems = {
            matches: [], 
            facts: [], 
            notes: [], 
        };

        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: rd.descriptor, row });

        await flushPromises();

        expect(wrapper.findAll('dl > div > dd')[index]!.text()).toContain('nur allgemeine Oberbegriffe gemeinsam');

        score.s = 0;
        await wrapper.setProps({ row: structuredClone(row) });

        expect(wrapper.findAll('dl > div > dd')[index]!.text()).not.toContain('nur allgemeine Oberbegriffe');
    });

    it('should keep "Patient öffnen" named while its label is visually hidden below 2xl', async () => {
        const row = structuredClone(sample.result.results[0]);
        const { wrapper } = mountComponent(DSimilarityResultRow, {
            descriptor: sample.descriptor, 
            row, 
            useCase: 'MTB', 
        });

        await flushPromises();

        const link = wrapper.get('a[target=_blank]');

        expect(link.text()).toContain('Patient öffnen');
        expect(link.get('.max-2xl\\:sr-only').text()).toBe('Patient öffnen');
        expect(link.attributes('title')).toBe('Patient öffnen (neuer Tab)');
        expect(wrapper.findAll('button').find((b) => b.text().includes('Vergleichen'))!.attributes('aria-label')).toMatch(/^Vergleichen: \S+$/);
    });
});

describe('DSimilarityResultRow', () => {
    const sample = cases[0];

    it('should expose rank, label and incomplete coverage', async () => {
        const row = structuredClone(sample.result.results[0]);

        row.S = 0.581;
        row.C = 0.5;
        row.modalities[0].w = 0;
        row.modalities[1].assessable = false;

        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: sample.descriptor, row });

        await flushPromises();

        expect(wrapper.text()).toContain(`${scoreName(sample.descriptor.aggregation.kind)} 0,58`);
        expect(wrapper.text()).not.toMatch(/Gesamt:|Abdeckung:|Treffer/);
        expect(wrapper.text()).toContain('2 von 3 vergleichbar');
        expect(wrapper.text()).toContain(`${sample.descriptor.modalities[0].label}: 0,70, nicht gewichtet`);
        expect(wrapper.findAll('[role=img]')).toHaveLength(0);
        expect(wrapper.text()).toContain(`${sample.descriptor.modalities[1].label}: nicht vergleichbar`);
        await wrapper.setProps({ row: { ...row, C: 1 } });
        expect(wrapper.text()).not.toContain('von 3 vergleichbar');
        wrapper.unmount();
    });
});
