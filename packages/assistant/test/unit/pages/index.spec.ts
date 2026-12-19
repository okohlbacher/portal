import type * as AuthupKit from '@authup/client-web-kit';
import { mountComponent } from '@dnpm-dip/vue/testing';
import { flushPromises } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import AssistantMessageList from '../../../src/runtime/components/AssistantMessageList.vue';
import AssistantPage from '../../../src/runtime/pages/index.vue';
import { eventsResponse } from '../../utils/stream';

const granted = vi.hoisted(() => new Set<string>());
const publicConfig = vi.hoisted(() => ({ assistantEnabled: true, assistantCareMode: false }));

vi.mock('nuxt/app', async () => {
    const vue = await import('vue');

    return {
        createError: (input: { statusMessage: string }) => new Error(input.statusMessage),
        defineNuxtComponent: vue.defineComponent,
        definePageMeta: () => undefined,
        useRuntimeConfig: () => ({ public: publicConfig }),
    };
});

vi.mock('@authup/client-web-kit', async (importOriginal) => {
    const actual = await importOriginal<typeof AuthupKit>();
    const vue = await import('vue');

    return {
        ...actual,
        usePermissionCheck: (ctx: { name: string }) => vue.ref(granted.has(ctx.name)),
    };
});

const mounted: VueWrapper[] = [];
const EXAMPLE = 'Wie viele Patienten mit Lungenkarzinom (C34) haben eine KRAS-Mutation?';

function mountPage(permissions: string[]) {
    granted.clear();
    permissions.forEach((permission) => granted.add(permission));

    const { wrapper } = mountComponent(AssistantPage);

    mounted.push(wrapper);

    return wrapper;
}

function modeButtons(wrapper: VueWrapper) {
    return wrapper.findAll('[aria-label="Zweck"] button').map((button) => button.text());
}

const CARE_PERMISSIONS = ['mtb_query_submit', 'mtb_result_summary_read', 'mtb_patient_record_read', 'mtb_patient_directory_read'];
const RD_CARE_PERMISSIONS = ['rd_query_submit', 'rd_result_summary_read', 'rd_patient_record_read', 'rd_patient_directory_read'];
const CARE_NOTICE = 'Zweck: Versorgung · protokolliert';
const RESEARCH_NOTICE = 'Keine Empfehlungen zu einzelnen Patienten.';
const CARE_TEMPLATE = 'Fasse die Befunde von Patient … zusammen.';
const SIMILARITY_TEMPLATE = 'Finde ähnliche Fälle zu Patient … und was ihnen empfohlen wurde.';

function useCaseButtons(wrapper: VueWrapper) {
    return wrapper.findAll('[aria-label="Anwendungsfall"] button').map((button) => button.text());
}

async function click(wrapper: VueWrapper, label: string) {
    const button = wrapper.findAll('button').find((item) => item.text() === label);

    expect(button, label).toBeDefined();
    await button!.trigger('click');
    await flushPromises();
}

function requestBodies(fetchMock: ReturnType<typeof vi.fn>) {
    return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

describe('assistant page', () => {
    afterEach(() => {
        mounted.splice(0).forEach((wrapper) => wrapper.unmount());
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        publicConfig.assistantCareMode = false;
    });

    it('offers the care mode only when the site enables it and the user may read records and the directory', () => {
        expect(modeButtons(mountPage(CARE_PERMISSIONS))).toEqual([]);

        publicConfig.assistantCareMode = true;

        expect(modeButtons(mountPage(CARE_PERMISSIONS.slice(0, 3)))).toEqual([]);
        expect(modeButtons(mountPage(CARE_PERMISSIONS.filter((permission) => permission !== 'mtb_patient_record_read')))).toEqual([]);
        expect(modeButtons(mountPage(CARE_PERMISSIONS))).toEqual(['Forschung', 'Versorgung']);
    });

    it('offers the care mode for RD with the RD permissions', () => {
        publicConfig.assistantCareMode = true;

        expect(modeButtons(mountPage(RD_CARE_PERMISSIONS.filter((permission) => permission !== 'rd_patient_record_read')))).toEqual([]);

        const wrapper = mountPage(RD_CARE_PERMISSIONS);

        expect(useCaseButtons(wrapper)).toEqual(['RD']);
        expect(modeButtons(wrapper)).toEqual(['Forschung', 'Versorgung']);
    });

    it('renders the purpose group beside the use-case group, not inside it', () => {
        publicConfig.assistantCareMode = true;

        const wrapper = mountPage(CARE_PERMISSIONS);

        expect(wrapper.find('[aria-label="Zweck"]').exists()).toBe(true);
        expect(wrapper.find('[aria-label="Anwendungsfall"] [aria-label="Zweck"]').exists()).toBe(false);
        expect(useCaseButtons(wrapper)).toEqual(['MTB']);
    });

    it('starts a new conversation when the user switches to care', async () => {
        publicConfig.assistantCareMode = true;

        const fetchMock = vi.fn()
            .mockResolvedValueOnce(eventsResponse([{ type: 'conversation', conversationId: 'conversation-1' }]))
            .mockResolvedValueOnce(eventsResponse([]));

        vi.stubGlobal('fetch', fetchMock);

        const wrapper = mountPage(CARE_PERMISSIONS);
        const list = wrapper.findComponent(AssistantMessageList);
        const listProps = () => list.props() as { messages: unknown[]; conversationId: string };

        await click(wrapper, EXAMPLE);

        expect(listProps().messages).toHaveLength(2);
        expect(listProps().conversationId).toBe('conversation-1');

        await click(wrapper, 'Versorgung');

        expect(listProps().messages).toEqual([]);
        expect(listProps().conversationId).toBeFalsy();

        list.vm.$emit('ask', 'Wie geht es weiter?');
        await flushPromises();

        expect(requestBodies(fetchMock)[1]).toEqual({
            useCase: 'mtb',
            mode: 'care',
            message: 'Wie geht es weiter?',
        });
    });

    it('falls back to research when the next use case has no care permissions', async () => {
        publicConfig.assistantCareMode = true;

        const fetchMock = vi.fn().mockResolvedValue(eventsResponse([]));

        vi.stubGlobal('fetch', fetchMock);

        const wrapper = mountPage([...CARE_PERMISSIONS, 'rd_query_submit', 'rd_result_summary_read']);

        await click(wrapper, 'Versorgung');

        expect(wrapper.text()).toContain(CARE_NOTICE);

        await click(wrapper, 'RD');

        expect(wrapper.find('[aria-label="Zweck"]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain(CARE_NOTICE);
        expect(wrapper.text()).toContain(RESEARCH_NOTICE);

        wrapper.findComponent(AssistantMessageList).vm.$emit('ask', 'Wie viele Fälle gibt es?');
        await flushPromises();

        expect(requestBodies(fetchMock)[0]).toEqual({
            useCase: 'rd',
            mode: 'research',
            message: 'Wie viele Fälle gibt es?',
        });
    });

    it('fills the composer with a care template instead of sending it', async () => {
        publicConfig.assistantCareMode = true;

        const fetchMock = vi.fn().mockResolvedValue(eventsResponse([]));
        const focus = vi.spyOn(HTMLTextAreaElement.prototype, 'focus');

        vi.stubGlobal('fetch', fetchMock);

        const wrapper = mountPage(CARE_PERMISSIONS);

        await click(wrapper, 'Versorgung');

        expect(wrapper.text()).toContain(CARE_TEMPLATE);
        expect(wrapper.text()).not.toContain(EXAMPLE);
        expect(wrapper.text()).not.toMatch(/2DZWYQ|NAV0BJ/);

        await click(wrapper, CARE_TEMPLATE);

        const textarea = wrapper.find('textarea').element as HTMLTextAreaElement;
        const gap = CARE_TEMPLATE.indexOf('…');

        expect(fetchMock).not.toHaveBeenCalled();
        expect(textarea.value).toBe(CARE_TEMPLATE);
        expect(focus).toHaveBeenCalled();
        expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([gap, gap + 1]);
    });

    it('offers the similarity template only with the similarity permission', async () => {
        publicConfig.assistantCareMode = true;

        const without = mountPage(CARE_PERMISSIONS);

        await click(without, 'Versorgung');

        expect(without.text()).toContain(CARE_TEMPLATE);
        expect(without.text()).not.toContain(SIMILARITY_TEMPLATE);

        const withSimilarity = mountPage([...CARE_PERMISSIONS, 'mtb_similarity_search']);

        expect(withSimilarity.text()).not.toContain(SIMILARITY_TEMPLATE);

        await click(withSimilarity, 'Versorgung');

        expect(withSimilarity.text()).toContain(SIMILARITY_TEMPLATE);
    });

    it('sends care-mode questions with mode care and shows the care notice', async () => {
        publicConfig.assistantCareMode = true;

        const fetchMock = vi.fn().mockResolvedValue(eventsResponse([]));

        vi.stubGlobal('fetch', fetchMock);

        const wrapper = mountPage(CARE_PERMISSIONS);
        const care = wrapper.findAll('[aria-label="Zweck"] button').find((button) => button.text() === 'Versorgung');

        await care?.trigger('click');

        expect(care?.attributes('aria-pressed')).toBe('true');
        expect(wrapper.text()).toContain(CARE_NOTICE);

        wrapper.findComponent(AssistantMessageList).vm.$emit('ask', 'Fasse ABC123 zusammen.');
        await flushPromises();

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ useCase: 'mtb', mode: 'care' });
    });

    it('offers a use case only with both query-submit and result-summary-read permission', () => {
        const wrapper = mountPage(['mtb_query_submit', 'mtb_result_summary_read', 'rd_query_submit']);

        expect(useCaseButtons(wrapper)).toEqual(['MTB']);
    });

    it('offers no use case to a user who may submit queries but not read results', () => {
        const wrapper = mountPage(['mtb_query_submit', 'rd_query_submit']);

        expect(useCaseButtons(wrapper)).toEqual([]);
        expect(wrapper.text()).toContain('Für keinen Datenbereich sind die Berechtigungen zum Erstellen von Abfragen und zum Lesen der Ergebnisse vorhanden.');
    });

    it('sends an example question for an offered use case', async () => {
        const fetchMock = vi.fn().mockResolvedValue(eventsResponse([]));

        vi.stubGlobal('fetch', fetchMock);

        const wrapper = mountPage(['mtb_query_submit', 'mtb_result_summary_read']);
        const example = wrapper.findAll('button').find((button) => button.text() === EXAMPLE);

        await example?.trigger('click');
        await flushPromises();

        expect(fetchMock).toHaveBeenCalledOnce();
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            useCase: 'mtb',
            mode: 'research',
            message: EXAMPLE,
        });
    });

    it('offers and sends no example question to a user who may not read results', async () => {
        const fetchMock = vi.fn().mockResolvedValue(eventsResponse([]));

        vi.stubGlobal('fetch', fetchMock);

        const wrapper = mountPage(['mtb_query_submit']);

        expect(wrapper.text()).not.toContain(EXAMPLE);

        wrapper.findComponent(AssistantMessageList).vm.$emit('ask', EXAMPLE);
        await flushPromises();

        expect(fetchMock).not.toHaveBeenCalled();
    });
});
