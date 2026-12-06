import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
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

import DSimilarityRowItems from '../../../src/components/core/similarity/DSimilarityRowItems.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityResultRow', () => {
    it.each(cases)('should name each modality with a value or state in the narrow text for $name', async (fixture) => {
        const row = structuredClone(fixture.result.results[0]);
        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: fixture.descriptor, row });

        await flushPromises();

        if (fixture.descriptor.modalityScale.kind === 'NONE') {
            return;
        }

        for (const modality of fixture.descriptor.modalities) {
            const score = row.modalities.find((entry) => entry.modality === modality.id)!;
            let value = 'nicht bewertet';

            if (fixture.descriptor.aggregation.kind === 'WEIGHTED_SUM' && (score.w ?? score.step ?? 0) === 0) {
                value = 'nicht gewichtet';
            } else if (!score.assessable) {
                value = 'nicht vergleichbar';
            } else if (score.s !== null) {
                const digits = fixture.descriptor.modalityScale.kind === 'PERCENTILE' ? 1 : 2;

                value = score.s.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
            }

            expect(wrapper.text()).toContain(`${modality.label} ${value}`);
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

            for (const score of row.modalities) {
                for (const note of score.rowItems.notes) {
                    expect(wrapper.text()).toContain(note.text);
                }
            }

            if (row.modalities.length && descriptor.modalityScale.kind !== 'NONE') {
                row.modalities[0].w = 1;
                row.modalities[0].step = 1;
                row.modalities[0].assessable = false;
                await wrapper.setProps({ row: structuredClone(row) });
                expect(wrapper.text()).toContain(`${descriptor.modalities[0].label}: nicht vergleichbar`);
                row.modalities[0].assessable = true;
                row.modalities[0].s = null;
                await wrapper.setProps({ row: structuredClone(row) });
                expect(wrapper.text()).toContain('–');
            }

            expect(wrapper.text()).toContain('–');
            await wrapper.findAll('button')[0].trigger('click');
            expect(wrapper.emitted('compare')).toHaveLength(1);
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
        it('should omit a weight-off cell', async () => {
            const row = structuredClone(sample.result.results[0]);

            row.modalities[0].w = 0;
            row.modalities[0].step = 0;

            const { wrapper } = mountComponent(DSimilarityResultRow, { row, descriptor: sample.descriptor });

            await flushPromises();
            expect(wrapper.text()).not.toContain(`${sample.descriptor.modalities[0].label}:`);
            expect(wrapper.text()).toContain(`${sample.descriptor.modalities[0].label} nicht gewichtet`);
            expect(wrapper.text()).not.toContain('Gewicht „aus“');
        });
    });
});

describe('DSimilarityResultRow', () => {
    const sample = cases[0];

    it('should share a single explanation flow across the whole result row', async () => {
        const { wrapper } = mountComponent(DSimilarityResultRow, { descriptor: sample.descriptor, row: sample.result.results[0] });

        await flushPromises();

        const flows = wrapper.findAllComponents(DSimilarityRowItems);

        expect(flows).toHaveLength(1);
        expect(flows[0].element.parentElement?.tagName).toBe('ARTICLE');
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
        expect(wrapper.text()).toContain('vergleichbar in');
        expect(wrapper.text()).toContain('nicht gewichtet');
        expect(wrapper.findAll('[role=img]')).toHaveLength(0);
        expect(wrapper.text()).toContain(`${sample.descriptor.modalities[1].label}: nicht vergleichbar`);
        await wrapper.setProps({ row: { ...row, C: 1 } });
        expect(wrapper.text()).not.toContain('vergleichbar in');
        wrapper.unmount();
    });
});
