import { defineComponent, h } from 'vue';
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

import DSimilarityStatusBar from '../../../src/components/core/similarity/DSimilarityStatusBar.vue';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('DSimilarityStatusBar', () => {
    it('should omit unavailable counts and keep the complete feedback in the live region', async () => {
        const fixture = cases[0];
        const reason = 'Ergebnis aktualisiert – die vollständige Rückmeldung bleibt auch bei langen Beschreibungen erhalten.';
        const { wrapper } = mountComponent(DSimilarityStatusBar, {
            descriptor: fixture.descriptor,
            counts: {
                ...fixture.result.counts,
                eligible: null,
                byLabel: null,
            },
            reason,
        });

        await flushPromises();
        expect(wrapper.text()).not.toContain('davon');
        expect(wrapper.text().replace(reason, '')).not.toContain('–');
        expect(wrapper.get('[aria-live=polite]').text()).toContain(reason);
        expect(wrapper.get('[title]').attributes('title')).toBe(reason);
        expect(wrapper.get('[title]').text()).toBe(reason);
        expect(wrapper.findAll('[data-tone]')).toHaveLength(0);
        await wrapper.setProps({
            counts: {
                ...fixture.result.counts,
                byLabel: Object.fromEntries(fixture.descriptor.labels.map((label, index) => [label.id, index])),
            },
        });
        expect(wrapper.findAll('[data-tone]')).toHaveLength(fixture.descriptor.labels.length - 1);
    });

    it('should distinguish loading configuration from recalculating results', async () => {
        const { wrapper } = mountComponent(DSimilarityStatusBar, { warnings: [], status: 'loading' });

        await flushPromises();

        expect(wrapper.find('[role=status]').exists()).toBe(false);
        await wrapper.setProps({ descriptor: cases[0].descriptor });
        expect(wrapper.get('[role=status]').text()).toBe('Ähnliche Patienten werden gesucht …');
        await wrapper.setProps({ status: 'requerying' });
        expect(wrapper.get('[role="status"]').text()).toBe('Ergebnis wird aktualisiert …');
        wrapper.unmount();
    });
});

describe('DSimilarityStatusBar', () => {
    it('should show readable counts without zero label counts and keep the controls on the same line', async () => {
        const fixture = cases[1];
        const { descriptor } = fixture;
        const counts = {
            ...fixture.result.counts,
            checked: 10328,
            byLabel: Object.fromEntries(descriptor.labels.map((l, index) => [l.id, index * 1000])),
        };
        const host = defineComponent({ setup: () => () => h(DSimilarityStatusBar, { counts, descriptor }, { default: () => h('span', { 'data-testid': 'controls' }, 'Steuerung') }) });
        const { wrapper } = mountComponent(host);

        await flushPromises();

        expect(wrapper.text()).not.toContain('Durchsucht:');
        expect(wrapper.text()).toContain(`10.328 Fälle geprüft, davon ${counts.eligible!.toLocaleString('de-DE')} vergleichbar · ${counts.returned} angezeigt`);
        expect(wrapper.text()).toContain('1.000');
        expect(wrapper.text()).not.toContain(`${descriptor.labels[0].text} 0`);
        expect(wrapper.find('[data-testid=controls]').exists()).toBe(true);
        expect(wrapper.find('[aria-live=polite] [data-testid=controls]').exists()).toBe(false);
        wrapper.unmount();
    });
});
