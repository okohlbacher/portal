import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { useAssistantChat } from '../../../src/runtime/composables';
import type {
    AssistantEvent,
    IDistributionCard,
    IQueryCard,
    ITableCard,
} from '../../../src/runtime/shared/types';
import { controlledFetch, eventsResponse } from '../../utils/stream';

vi.mock('@authup/client-web-kit', () => ({ injectStore: () => ({ accessToken: 'test-token' }) }));

function queryCard(count: number): IQueryCard {
    return {
        useCase: 'mtb',
        handle: 'q1',
        queryId: 'query-1',
        statement: `${count} Treffer`,
        criteria: [],
        count,
        url: '/mtb/query/query-1/summary',
        expiresAt: '2030-01-01T00:00:00.000Z',
    };
}

function resultCard(extra: Partial<IDistributionCard> = {}): IDistributionCard {
    return {
        kind: 'distribution',
        useCase: 'mtb',
        handle: 'q1',
        queryId: 'query-1',
        view: 'demographics',
        title: 'Altersverteilung',
        unit: 'Patienten',
        keyLabel: 'Alter',
        total: 2,
        rows: [],
        ...extra,
    };
}

function survivalCard(rows: (string | number)[][]): ITableCard {
    return {
        kind: 'table',
        useCase: 'mtb',
        handle: 'q1',
        queryId: 'query-1',
        view: 'survival-statistics',
        title: 'Gesamtüberleben',
        unit: 'Tage',
        columns: ['Gruppe', 'Median (Tage)'],
        rows,
        note: 'Median 0 = nicht erreicht',
    };
}

const runningStep: AssistantEvent = {
    type: 'step',
    step: {
        id: 'step-1',
        tool: 'run_query',
        label: 'Abfrage ausführen',
        status: 'running',
    },
};

function answer(turn: number): AssistantEvent {
    return {
        type: 'answer',
        text: 'Antwort',
        unverifiedNumbers: [],
        turn,
    };
}

describe('useAssistantChat', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('builds the turn from streamed events and updates steps and query cards', async () => {
        const events: AssistantEvent[] = [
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
            { type: 'query', card: queryCard(1) },
            { type: 'result', card: resultCard() },
            {
                type: 'step',
                step: {
                    id: 'step-1',
                    tool: 'run_query',
                    label: 'Abfrage ausführen',
                    status: 'ok',
                    summary: '2 Treffer',
                },
            },
            { type: 'query', card: queryCard(2) },
            {
                type: 'answer',
                text: 'Es gibt **2** Treffer.',
                unverifiedNumbers: ['3'],
                turn: 1,
            },
            {
                type: 'done',
                model: 'test-model',
                steps: 1,
                durationMs: 1250,
            },
        ];
        const fetchMock = vi.fn().mockResolvedValue(eventsResponse(events));

        vi.stubGlobal('fetch', fetchMock);

        const chat = useAssistantChat();

        await chat.send('Wie viele Treffer gibt es?');

        expect(chat.messages.value).toHaveLength(2);
        expect(chat.messages.value[0]).toMatchObject({
            role: 'user',
            text: 'Wie viele Treffer gibt es?',
        });
        expect(chat.conversationId.value).toBe('conversation-1');
        expect(chat.busy.value).toBe(false);

        const message = chat.messages.value[1];

        expect(message.steps).toHaveLength(1);
        expect(message.steps[0]).toMatchObject({
            id: 'step-1',
            status: 'ok',
            summary: '2 Treffer',
        });
        expect(message.cards).toHaveLength(2);
        expect(message.cards[0]).toMatchObject({
            handle: 'q1',
            count: 2,
        });
        expect(message.cards[1]).toMatchObject({
            kind: 'distribution',
            title: 'Altersverteilung',
        });
        expect(message).toMatchObject({
            text: 'Es gibt **2** Treffer.',
            unverifiedNumbers: ['3'],
            turn: 1,
            model: 'test-model',
            durationMs: 1250,
        });

        const [, init] = fetchMock.mock.calls[0];

        expect(fetchMock.mock.calls[0][0]).toBe('/assistant-api/chat');
        expect(init.headers.authorization).toBe('Bearer test-token');
        expect(init.headers.accept).toBe('text/event-stream, application/json');
        expect(JSON.parse(init.body)).toEqual({
            useCase: 'mtb',
            mode: 'research',
            message: 'Wie viele Treffer gibt es?',
        });
    });

    it('aborts the active request', async () => {
        let requestSignal: AbortSignal | undefined;
        const fetchMock = vi.fn().mockImplementation((_url, init: RequestInit) => new Promise((_resolve, reject) => {
            requestSignal = init.signal as AbortSignal;
            requestSignal.addEventListener('abort', () => {
                const error = new Error('Aborted');

                error.name = 'AbortError';
                reject(error);
            });
        }));

        vi.stubGlobal('fetch', fetchMock);

        const chat = useAssistantChat();

        const pending = chat.send('Frage');

        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
        chat.abort();
        await pending;

        expect(requestSignal?.aborted).toBe(true);
        expect(chat.busy.value).toBe(false);
        expect(chat.messages.value[1].error).toBeUndefined();
    });

    it.each([
        [401, 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.'],
        [429, 'Das Anfragelimit wurde erreicht. Bitte versuchen Sie es in einer Minute erneut.'],
    ])('shows a German error for HTTP %i', async (status, message) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));

        const chat = useAssistantChat();

        await chat.send('Frage');

        expect(chat.messages.value[1].error).toBe(message);
        expect(chat.busy.value).toBe(false);
    });

    it('shows the server message for a care-mode 403', async () => {
        const body = {
            error: true,
            statusCode: 403,
            statusMessage: 'Forbidden',
            message: 'Der Versorgungsmodus ist an diesem Standort nicht freigeschaltet.',
        };

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body, { status: 403 })));

        const chat = useAssistantChat();

        chat.selectedMode.value = 'care';
        await chat.send('Fasse den Patienten zusammen.');

        expect(chat.messages.value[1]?.error).toBe('Der Versorgungsmodus ist an diesem Standort nicht freigeschaltet.');
        expect(chat.busy.value).toBe(false);
    });

    it.each([
        ['no body', () => new Response(null, { status: 403 })],
        ['an HTML body', () => new Response('<html></html>', { status: 403, headers: { 'content-type': 'text/html' } })],
        ['only the status text', () => Response.json({ statusMessage: 'Forbidden', message: 'Forbidden' }, { status: 403 })],
    ])('falls back to a care-mode text for a care-mode 403 with %s', async (_label, response) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));

        const chat = useAssistantChat();

        chat.selectedMode.value = 'care';
        await chat.send('Frage');

        expect(chat.messages.value[1]?.error).toBe('Der Versorgungsmodus ist nicht verfügbar. Wechseln Sie zu Forschung.');
    });

    it('shows the server message for a care-mode 503, and the generic 503 text without one', async () => {
        const message = 'Das Zugriffsprotokoll ist nicht beschreibbar; der Versorgungsmodus ist gesperrt.';

        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(Response.json({ statusMessage: 'Service Unavailable', message }, { status: 503 }))
            .mockResolvedValueOnce(new Response(null, { status: 503 }))
            .mockResolvedValueOnce(Response.json({ statusMessage: 'Service Unavailable', message }, { status: 503 })));

        const chat = useAssistantChat();

        chat.selectedMode.value = 'care';
        await chat.send('Frage');
        await chat.send('Frage');

        expect(chat.messages.value[1]?.error).toBe(message);
        expect(chat.messages.value[3]?.error).toBe('Der Assistent ist vorübergehend nicht verfügbar. Bitte versuchen Sie es später erneut.');

        chat.selectedMode.value = 'research';
        await chat.send('Frage');

        expect(chat.messages.value.at(-1)?.error).toBe('Der Assistent ist vorübergehend nicht verfügbar. Bitte versuchen Sie es später erneut.');
    });

    it('keeps the generic text for a research-mode 403', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ message: 'Ihnen fehlt die Berechtigung.' }, { status: 403 })));

        const chat = useAssistantChat();

        await chat.send('Frage');

        expect(chat.messages.value[1]?.error).toBe('Sie haben keine Berechtigung, den Assistenten zu verwenden.');
    });

    it('marks running steps as aborted and shows a notice when the stream ends without an answer', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(eventsResponse([runningStep])));

        const chat = useAssistantChat();

        await chat.send('Frage');

        const message = chat.messages.value[1];

        expect(message.steps[0]?.status).toBe('aborted');
        expect(message.notice).toBe('Verbindung unterbrochen. Bitte stellen Sie die Frage erneut.');
        expect(message.error).toBeUndefined();
    });

    it('marks running steps as aborted and shows a notice when the user cancels', async () => {
        const stream = controlledFetch();

        vi.stubGlobal('fetch', stream.fetch);

        const chat = useAssistantChat();
        const pending = chat.send('Frage');

        stream.push(runningStep);
        await vi.waitFor(() => expect(chat.messages.value[1].steps).toHaveLength(1));
        chat.abort();
        await pending;

        const message = chat.messages.value[1];

        expect(message.steps[0]?.status).toBe('aborted');
        expect(message.notice).toBe('Abgebrochen.');
    });

    it('adds no notice when the answer arrived', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(eventsResponse([answer(1)])));

        const chat = useAssistantChat();

        await chat.send('Frage');

        expect(chat.messages.value[1].notice).toBeUndefined();
    });

    it('refreshes the card of an earlier turn when its query is re-emitted', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(eventsResponse([
                { type: 'conversation', conversationId: 'conversation-1' },
                { type: 'query', card: queryCard(2) },
                answer(1),
            ]))
            .mockResolvedValueOnce(eventsResponse([
                { type: 'query', card: { ...queryCard(2), expiresAt: '2031-01-01T00:00:00.000Z' } },
                { type: 'result', card: resultCard() },
                {
                    type: 'query',
                    card: {
                        ...queryCard(5), 
                        handle: 'q2', 
                        queryId: 'query-2', 
                    }, 
                },
                answer(2),
            ]));

        vi.stubGlobal('fetch', fetchMock);

        const chat = useAssistantChat();

        await chat.send('Wie viele?');
        await chat.send('Und die Altersverteilung?');

        const [, first, , second] = chat.messages.value;

        expect(first.cards).toEqual([{ ...queryCard(2), expiresAt: '2031-01-01T00:00:00.000Z' }]);
        expect(second.cards.map((card) => card.handle)).toEqual(['q1', 'q2']);
        expect(second.cards[0]).toMatchObject({ kind: 'distribution' });
    });

    it('keeps an earlier card when a new conversation reuses its handle for another query', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(eventsResponse([{ type: 'query', card: queryCard(2) }, answer(1)]))
            .mockResolvedValueOnce(eventsResponse([{ type: 'query', card: { ...queryCard(7), queryId: 'query-9' } }, answer(1)]));

        vi.stubGlobal('fetch', fetchMock);

        const chat = useAssistantChat();

        await chat.send('Erste Frage');
        await chat.send('Zweite Frage');

        expect(chat.messages.value[1].cards).toEqual([queryCard(2)]);
        expect(chat.messages.value[3].cards).toEqual([{ ...queryCard(7), queryId: 'query-9' }]);
    });

    it('replaces a repeated result card instead of stacking it', async () => {
        const gender = resultCard({ title: 'Geschlechterverteilung', keyLabel: 'Geschlecht' });

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(eventsResponse([
            { type: 'result', card: resultCard() },
            { type: 'result', card: gender },
            { type: 'result', card: resultCard() },
            answer(1),
        ])));

        const chat = useAssistantChat();

        await chat.send('Frage');

        expect(chat.messages.value[1].cards).toEqual([resultCard(), gender]);
    });

    it('keeps result cards of one view that differ only in their rows', async () => {
        const byEntity = survivalCard([['C34', 400], ['C18', 900]]);
        const byTreatment = survivalCard([['ja', 700], ['nein', 300]]);

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(eventsResponse([
            { type: 'result', card: byEntity },
            { type: 'result', card: byTreatment },
            answer(1),
        ])));

        const chat = useAssistantChat();

        await chat.send('Frage');

        expect(chat.messages.value[1].cards).toEqual([byEntity, byTreatment]);
    });

    it('resets the conversation and keeps the selected use case', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(eventsResponse([
            { type: 'conversation', conversationId: 'conversation-1' },
        ])));

        const chat = useAssistantChat();

        chat.selectedUseCase.value = 'rd';
        await chat.send('Frage');

        chat.reset();

        expect(chat.messages.value).toEqual([]);
        expect(chat.conversationId.value).toBeUndefined();
        expect(chat.selectedUseCase.value).toBe('rd');
    });
});
