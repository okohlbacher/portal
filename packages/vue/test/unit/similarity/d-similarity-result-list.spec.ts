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

    it('should leave the bar legend to the workspace and explain faded and missing criteria per row accessibly', async () => {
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

        expect(wrapper.text()).not.toContain('Balken:');
        expect(wrapper.text()).not.toContain('nicht gewichtet:');
        expect(wrapper.findAll('article')).toHaveLength(2);
        expect(wrapper.get('article').text()).toContain(`${off}: 0,70, nicht gewichtet`);
        expect(wrapper.get('article').text()).toContain(`${missing}: nicht vergleichbar`);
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
        await wrapper.findAll('button').filter((button) => button.text().startsWith('Vergleichen'))[1].trigger('click');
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

        expect(wrapper.findAll('h3').filter((p) => p.text().includes('zählt nicht als Treffer'))).toHaveLength(1);
        expect(wrapper.findAll('h3').filter((heading) => !heading.element.closest('article'))).toHaveLength(3);
        expect(wrapper.findAll('article h3')).toHaveLength(1);
        expect(wrapper.findAll('article h4')).toHaveLength(4);
        await wrapper.setProps({ sortMode: 'SCORE' });
        expect(wrapper.findAll('h3')).toHaveLength(5);
        expect(wrapper.findAll('article h3')).toHaveLength(5);
        expect(wrapper.text()).not.toContain('zählt nicht als Treffer');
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
        expect(wrapper.get('h3').text()).toContain('schwächere Ähnlichkeit, zählt nicht als Treffer');
        await wrapper.setProps({ rows: [{ ...row, label: high.id }] });
        expect(wrapper.findAll('h3').map((heading) => heading.element.closest('article') !== null)).toEqual([true]);
    });

    it('should link each row to the patient in a new tab when the use case is known', async () => {
        const rows = sample.result.results.slice(0, 1);
        const { wrapper } = mountComponent(DSimilarityResultList, {
            descriptor: sample.descriptor, 
            rows, 
            useCase: 'MTB', 
        });

        await flushPromises();

        const link = wrapper.get('article a');

        expect(link.attributes('href')).toBe(`/mtb/patients/${encodeURIComponent(rows[0].patientId)}`);
        expect(link.attributes('target')).toBe('_blank');
        expect(link.attributes('rel')).toBe('noopener');
    });

    it('should replace an empty list with a title and description without a heading', async () => {
        const { wrapper } = mountComponent(DSimilarityResultList, { descriptor: sample.descriptor, rows: [] });

        await flushPromises();
        expect(wrapper.get('[role=status]').text()).toContain('Kein Fall erfüllt die aktuellen Bedingungen.');
        expect(wrapper.get('[role=status]').text()).toContain('Nehmen Sie „muss übereinstimmen“');
        expect(wrapper.find('h1, h2, h3, [role=heading]').exists()).toBe(false);
    });
});
