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
    describe('DSimilarityStatusBar', () => {
        it('should omit an empty searched-pools line', async () => {
            const rd = cases[1];
            const { wrapper } = mountComponent(DSimilarityStatusBar, {
                filters: rd.config.filters,
                parameters: Object.fromEntries(rd.config.filters.map((filter) => [filter.id, false])),
                warnings: [],
            });

            await flushPromises();

            expect(wrapper.text()).not.toContain('Durchsucht:');
        });
    });
});

describe('DSimilarityStatusBar', () => {
    it('should show selected case filters and readable counts without zero label counts', async () => {
        const fixture = cases[1];
        const filters = fixture.config.filters.filter((f) => f.kind === 'BOOLEAN');
        const parameters = Object.fromEntries(filters.map((f, index) => [f.id, index !== 0]));
        const { descriptor } = fixture;
        const counts = { ...fixture.result.counts, byLabel: Object.fromEntries(descriptor.labels.map((l, index) => [l.id, index])) };
        const { wrapper } = mountComponent(DSimilarityStatusBar, {
            counts,
            descriptor,
            warnings: [],
            filters,
            parameters,
        });

        await flushPromises();

        expect(wrapper.text()).toContain(`Durchsucht: ${filters.slice(1).map((f) => f.label).join(' und ')}`);
        expect(wrapper.text()).toContain(`${filters.slice(1).map((f) => f.label).join(' und ')} · ${counts.checked}`);
        expect(wrapper.text()).toContain(`${counts.checked} Fälle geprüft, davon ${counts.eligible} vergleichbar · ${counts.returned} angezeigt`);
        expect(wrapper.text()).not.toContain(`${descriptor.labels[0].text}: 0`);
        wrapper.unmount();
    });
});
