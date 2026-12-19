import { enableAutoUnmount } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import DSimilarityLabel from '../../../src/components/core/similarity/DSimilarityLabel.vue';
import { mountComponent } from '../../../src/testing';
import { cases } from './helpers';

enableAutoUnmount(afterEach);

describe('DSimilarityLabel', () => {
    it.each([
        ['HIGH', ['bg-success-500/20', 'text-success-800', 'dark:text-success-200']],
        ['MEDIUM', ['bg-warning-500/20', 'text-warning-800', 'dark:text-warning-200']],
        ['LOW', ['bg-fg/10', 'text-fg']],
        ['NONE', ['text-fg-muted']],
    ] as const)('should colour tone %s in one text-high pill shape and preserve the symbol and text', async (tone, colours) => {
        const label = { ...cases[0].descriptor.labels[0], tone };
        const { wrapper } = mountComponent(DSimilarityLabel, { label });

        expect(wrapper.text()).toBe(`${label.symbol} ${label.text}`);
        expect(wrapper.attributes('data-tone')).toBe(tone);
        expect(wrapper.classes().filter((name) => /(^|:)(bg|text)-(?!xs$)/.test(name)).sort()).toEqual([...colours].sort());
        expect(wrapper.classes()).toEqual(expect.arrayContaining(['rounded-full', 'px-1.5', 'text-xs']));
        expect(wrapper.classes().filter((name) => /^(py-|border|text-sm$)/.test(name))).toEqual([]);
        await wrapper.setProps({ label: { ...label, symbol: '' } });
        expect(wrapper.text()).toBe(label.text);
    });

    it('should show the descriptor label and a placeholder when absent', async () => {
        const label = cases[0].descriptor.labels[0];
        const { wrapper } = mountComponent(DSimilarityLabel, { label });

        expect(wrapper.text()).toBe(`${label.symbol ? `${label.symbol} ` : ''}${label.text}`);
        await wrapper.setProps({ label: undefined });
        expect(wrapper.text()).toBe('–');
    });

    it('should hide the tier glyphs from screen readers and name the tier with a noun on request', async () => {
        const label = cases[0].descriptor.labels[0];
        const { wrapper } = mountComponent(DSimilarityLabel, { label, noun: true });

        expect(wrapper.text()).toBe(`${label.symbol} Übereinstimmung ${label.text}`);
        expect(wrapper.get('[aria-hidden=true]').text()).toBe(label.symbol);
    });
});
