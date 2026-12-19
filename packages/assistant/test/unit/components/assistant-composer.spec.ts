import { mountComponent } from '@dnpm-dip/vue/testing';
import {
    describe,
    expect,
    it,
} from 'vitest';
import AssistantComposer from '../../../src/runtime/components/AssistantComposer.vue';

describe('AssistantComposer', () => {
    it('keeps the draft when Enter is pressed while an answer is running', async () => {
        const { wrapper } = mountComponent(AssistantComposer, { busy: true });
        const textarea = wrapper.find('textarea');

        await textarea.setValue('Folgefrage, lang getippt');
        await textarea.trigger('keydown', { key: 'Enter' });

        expect(wrapper.emitted('submit')).toBeUndefined();
        expect(textarea.element.value).toBe('Folgefrage, lang getippt');

        wrapper.unmount();
    });

    it('sends and clears the draft on Enter when idle', async () => {
        const { wrapper } = mountComponent(AssistantComposer, { busy: false });
        const textarea = wrapper.find('textarea');

        await textarea.setValue(' Frage ');
        await textarea.trigger('keydown', { key: 'Enter' });

        expect(wrapper.emitted('submit')).toEqual([['Frage']]);
        expect(textarea.element.value).toBe('');

        wrapper.unmount();
    });
});
