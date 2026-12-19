import { mountComponent } from '@dnpm-dip/vue/testing';
import {
    describe,
    expect,
    it,
} from 'vitest';
import AssistantStepList from '../../../src/runtime/components/AssistantStepList.vue';

describe('AssistantStepList', () => {
    it('is collapsed by default and toggles the step details', async () => {
        const { wrapper } = mountComponent(AssistantStepList, {
            steps: [
                {
                    id: 'step-1',
                    tool: 'run_query',
                    label: 'Abfrage ausführen',
                    status: 'ok',
                    summary: '12 Treffer',
                },
            ],
        });
        const toggle = wrapper.find('button');
        const bodyId = toggle.attributes('aria-controls');
        const findBody = () => wrapper.find(`[id="${bodyId}"]`);

        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(findBody().exists()).toBe(false);

        await toggle.trigger('click');

        expect(toggle.attributes('aria-expanded')).toBe('true');
        expect(findBody().exists()).toBe(true);
        expect(findBody().text()).toContain('Abfrage ausführen');
        expect(findBody().text()).toContain('12 Treffer');

        await toggle.trigger('click');

        expect(toggle.attributes('aria-expanded')).toBe('false');
        expect(findBody().exists()).toBe(false);
    });
});
