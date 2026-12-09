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

import { defineComponent, h } from 'vue';
import DSimilarityResultList from '../../../src/components/core/similarity/DSimilarityResultList.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityResultList', () => {
    const sample = cases[0];

    it('should explain bars, faded and missing criteria once in the legend and per row accessibly', async () => {
        const row = structuredClone(sample.result.results[0]);

        row.modalities[0].w = 0;
        row.modalities[0].step = 0;
        row.modalities[0].assessable = true;
        row.modalities[0].s = 0.7;
        row.modalities[1].w = 1;
        row.modalities[1].step = 1;
        row.modalities[1].assessable = false;

        const { wrapper } = mountComponent(DSimilarityResultList, { descriptor: sample.descriptor, rows: [row, { ...row, patientId: 'zweiter' }] });

        await flushPromises();

        const off = sample.descriptor.modalities[0].label;
        const missing = sample.descriptor.modalities[1].label;
        const legends = wrapper.findAll('p').filter((p) => p.text().startsWith('Balken:'));

        expect(legends).toHaveLength(1);
        expect(legends[0].text().replace(/\s+/g, ' ')).toBe('Balken: Übereinstimmung je Kriterium (0 bis 1) · blass: nicht gewichtet · nicht vergleichbar');
        expect(legends[0].element.closest('ul')).toBeNull();
        expect(wrapper.text()).not.toContain('nicht gewichtet:');
        expect(wrapper.findAll('article')).toHaveLength(2);
        expect(wrapper.get('article').text()).toContain(`${off}: 0,70, nicht gewichtet`);
        expect(wrapper.get('article').text()).toContain(`${missing}: nicht vergleichbar`);

        await wrapper.setProps({ descriptor: { ...sample.descriptor, modalityScale: { kind: 'PERCENTILE', text: null } } });
        expect(wrapper.findAll('p').find((p) => p.text().startsWith('Balken:'))!.text()).not.toContain('(0 bis 1)');
        await wrapper.setProps({ descriptor: { ...sample.descriptor, modalityScale: { kind: 'NONE', text: null } } });
        expect(wrapper.text()).not.toContain('Balken:');
        await wrapper.setProps({ descriptor: sample.descriptor, rows: [] });
        expect(wrapper.text()).not.toContain('Balken:');
    });

    it('should forward the summary slot and compare events of each row', async () => {
        const rows = sample.result.results.slice(0, 2);
        const summary = vi.fn((scope : { row : { patientId : string }, modality? : string }) => h('span', `S ${scope.row.patientId} ${scope.modality}`));
        const onCompare = vi.fn();
        const host = defineComponent({
            setup: () => () => h(DSimilarityResultList, {
                descriptor: sample.descriptor,
                rows,
                onCompare,
            }, { summary }),
        });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        expect(wrapper.findAll('article')[1].text()).toContain(`S ${rows[1].patientId} ${sample.descriptor.modalities[0].id}`);
        await wrapper.findAll('button[aria-label="Vergleichen"]')[1].trigger('click');
        expect(onCompare).toHaveBeenCalledWith(rows[1]);
    });

    it('should group each label change and mark the first group below the threshold', async () => {
        const { descriptor } = sample;
        const high = descriptor.labels.find((l) => l.rank >= descriptor.hitMinRank)!;
        const low = descriptor.labels.find((l) => l.rank < descriptor.hitMinRank)!;
        const rows = [high, low, low, high, low].map((l, index) => ({
            ...sample.result.results[0],
            patientId: String(index),
            label: l.id,
        }));
        const { wrapper } = mountComponent(DSimilarityResultList, {
            descriptor,
            rows,
            sortMode: 'LABEL',
        });

        await flushPromises();

        expect(wrapper.findAll('[role=heading], h3').filter((p) => p.text().includes('Weitere Fälle'))).toHaveLength(1);
        expect(wrapper.findAll('[role=heading], h3')).toHaveLength(3);
        await wrapper.setProps({ sortMode: 'SCORE' });
        expect(wrapper.findAll('[role=heading], h3')).toHaveLength(0);
        expect(wrapper.text()).not.toContain('Weitere Fälle');
        wrapper.unmount();
    });
    it('should mark the first row only when it is below the threshold', async () => {
        const { descriptor } = sample;
        const low = descriptor.labels.find((l) => l.rank < descriptor.hitMinRank)!;
        const high = descriptor.labels.find((l) => l.rank >= descriptor.hitMinRank)!;
        const row = { ...sample.result.results[0], label: low.id };
        const { wrapper } = mountComponent(DSimilarityResultList, {
            descriptor,
            rows: [row],
            sortMode: 'LABEL',
        });

        await flushPromises();
        expect(wrapper.get('h3').text()).toContain(low.text);
        expect(wrapper.get('h3').text()).toContain('Weitere Fälle unterhalb der Trefferschwelle');
        await wrapper.setProps({ rows: [{ ...row, label: high.id }] });
        expect(wrapper.find('h3').exists()).toBe(false);
    });

    it('should replace an empty list with a title and description without a heading', async () => {
        const { wrapper } = mountComponent(DSimilarityResultList, { descriptor: sample.descriptor, rows: [] });

        await flushPromises();
        expect(wrapper.get('[role=status]').text()).toContain('Kein Fall erfüllt die aktuellen Bedingungen.');
        expect(wrapper.get('[role=status]').text()).toContain('Nehmen Sie „muss übereinstimmen“');
        expect(wrapper.find('h1, h2, h3, [role=heading]').exists()).toBe(false);
    });
});
