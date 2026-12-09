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
import { marker } from '../../../src/components/core/similarity/utils';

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

            expect(wrapper.text()).toContain(`${label.symbol ? `${label.symbol} ` : ''}${label.text}`);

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
                    expect(detail.text()).toContain(`${marker(note.tone)}${note.text}`);
                }

                for (const match of score.rowItems.matches) {
                    expect(detail.text()).toContain(`${marker(match.tone)}${match.display ?? '–'}${match.relation ? ` · ${match.relation}` : ''}`);
                }

                for (const fact of score.rowItems.facts) {
                    expect(detail.text()).toContain(`${fact.label}: ${fact.query ?? '–'} / ${fact.candidate ?? '–'}`);
                }
            }

            const noteText = (note : { tone : string, text : string }) => `${marker(note.tone)}${note.text}`;
            const notes = (row.rowItems?.notes ?? []).map(noteText);
            const modalityNotes = row.modalities.flatMap((score) => score.rowItems.notes.map(noteText));

            for (const note of notes.filter((text) => !modalityNotes.includes(text))) {
                expect(wrapper.text()).not.toContain(note);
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

            await wrapper.get('button[aria-label="Vergleichen"]').trigger('click');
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
            expect(wrapper.text()).toContain('Rangwert 0,63');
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
            expect(bar.classes()).toContain('opacity-40');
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
        const line = () => wrapper.findAll('dl > div').filter((entry) => !entry.find('dt').exists());

        expect(wrapper.text()).not.toContain('Gemeinsames Gen FBN1');
        expect(wrapper.text()).not.toContain('Phänotyp-Evidenz schwach');
        expect(label.attributes('title')).toBe('Gemeinsames Gen FBN1 (gleiches Gen) · Hinweis: Phänotyp-Evidenz schwach');
        expect(line()).toHaveLength(1);
        expect(line()[0].text()).toBe('≈ FBN1 · gleiches Gen · Alter: 6 / 7');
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

        expect(details[0].text()).toBe(`Zusammenfassung ${first.id}= KRAS G12C · gleiche Variante≈ –Alter: 61 / –${marker('WARN')}Wenig Daten`);
        expect(details[1].text()).toBe(`Zusammenfassung ${second.id}(nicht vergleichbar)`);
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

        expect(wrapper.text()).toContain('Rangwert 0,58');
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
