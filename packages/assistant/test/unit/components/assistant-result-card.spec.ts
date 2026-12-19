import { DKVChartTableSwitch } from '@dnpm-dip/vue';
import { mountComponent } from '@dnpm-dip/vue/testing';
import {
    describe,
    expect,
    it,
} from 'vitest';
import AssistantResultCard from '../../../src/runtime/components/AssistantResultCard.vue';
import type { IDistributionCard } from '../../../src/runtime/shared/types';

describe('AssistantResultCard', () => {
    it('maps distribution rows and appends Sonstige', () => {
        const card: IDistributionCard = {
            kind: 'distribution',
            useCase: 'rd',
            handle: 'q1',
            queryId: 'query-1',
            view: 'demographics',
            title: 'Geschlechterverteilung',
            unit: 'Fälle',
            keyLabel: 'Geschlecht',
            total: 10,
            rows: [
                {
                    key: 'female',
                    label: 'Weiblich',
                    count: 6,
                    percent: 60,
                },
            ],
            other: {
                count: 4,
                percent: 40,
            },
        };
        const { wrapper } = mountComponent(AssistantResultCard, { card });
        const chartTable = wrapper.findComponent(DKVChartTableSwitch);

        expect(chartTable.props('data')).toEqual([
            {
                key: 'Weiblich',
                value: {
                    count: 6,
                    percent: 60,
                },
            },
            {
                key: 'Sonstige',
                value: {
                    count: 4,
                    percent: 40,
                },
            },
        ]);
        expect(wrapper.text()).toContain('Geschlechterverteilung');
        expect(wrapper.text()).toContain('Fälle');
        expect(wrapper.text()).toContain('N = 10');
    });
});
