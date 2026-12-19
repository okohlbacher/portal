import { mountComponent } from '@dnpm-dip/vue/testing';
import { RouterLinkStub } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import AssistantMessageList from '../../../src/runtime/components/AssistantMessageList.vue';
import { useAssistantChat } from '../../../src/runtime/composables';
import type { IQueryCard } from '../../../src/runtime/shared/types';
import { controlledFetch } from '../../utils/stream';

const mounted: VueWrapper[] = [];

const card: IQueryCard = {
    useCase: 'mtb',
    handle: 'q1',
    queryId: 'query-1',
    statement: 'Lungenkarzinom (C34): 312 von 10.329 Patienten',
    criteria: [],
    count: 312,
    total: 10329,
    url: '/mtb/query/query-1/summary',
    expiresAt: '2030-01-01T00:00:00.000Z',
};

function mountChat() {
    let chat!: ReturnType<typeof useAssistantChat>;
    const Chat = defineComponent({
        setup() {
            chat = useAssistantChat();

            return () => h(AssistantMessageList, {
                messages: chat.messages.value,
                useCase: 'mtb',
                conversationId: chat.conversationId.value ?? '',
                busy: chat.busy.value,
            });
        },
    });
    const { wrapper } = mountComponent(Chat, {}, {}, { onApp: (app) => app.component('NuxtLink', RouterLinkStub) });

    mounted.push(wrapper);

    return { chat, wrapper };
}

function assistantBubble(wrapper: VueWrapper) {
    return wrapper.find('article[aria-label="Antwort des Assistenten"]');
}

describe('assistant chat', () => {
    afterEach(() => {
        mounted.splice(0).forEach((wrapper) => wrapper.unmount());
        vi.unstubAllGlobals();
    });

    it('shows steps and the query card while the answer is still streaming', async () => {
        const stream = controlledFetch();

        vi.stubGlobal('fetch', stream.fetch);

        const { chat, wrapper } = mountChat();
        const pending = chat.send('Wie viele Patienten haben ein Lungenkarzinom?');

        stream.push(
            { type: 'conversation', conversationId: 'conversation-1' },
            {
                type: 'step',
                step: {
                    id: 'step-1',
                    tool: 'run_query',
                    label: 'Abfrage ausführen',
                    status: 'running',
                },
            },
            { type: 'query', card },
        );

        await vi.waitFor(() => {
            expect(assistantBubble(wrapper).text()).toContain('Verarbeitungsschritte (1)');
            expect(assistantBubble(wrapper).text()).toContain(card.statement);
        });
        expect(chat.busy.value).toBe(true);

        stream.close();
        await pending;
    });

    it('shows a cancel notice instead of an empty bubble and stops the running step', async () => {
        const stream = controlledFetch();

        vi.stubGlobal('fetch', stream.fetch);

        const { chat, wrapper } = mountChat();
        const pending = chat.send('Frage');

        stream.push({
            type: 'step',
            step: {
                id: 'step-1',
                tool: 'run_query',
                label: 'Abfrage ausführen',
                status: 'running',
            },
        });
        await vi.waitFor(() => expect(assistantBubble(wrapper).text()).toContain('Verarbeitungsschritte (1)'));

        chat.abort();
        await pending;
        await wrapper.find('button[aria-expanded]').trigger('click');

        const bubble = assistantBubble(wrapper);

        expect(bubble.text()).toContain('Abgebrochen.');
        expect(bubble.find('[aria-label="In Bearbeitung"]').exists()).toBe(false);
        expect(bubble.find('[aria-label="Abgebrochen"]').exists()).toBe(true);
    });

    it('does not leave an empty bubble when cancelled before any event', async () => {
        const stream = controlledFetch();

        vi.stubGlobal('fetch', stream.fetch);

        const { chat, wrapper } = mountChat();
        const pending = chat.send('Frage');

        await vi.waitFor(() => expect(stream.fetch).toHaveBeenCalledOnce());
        chat.abort();
        await pending;
        await vi.waitFor(() => expect(assistantBubble(wrapper).text()).toBe('Abgebrochen.'));
    });
});
