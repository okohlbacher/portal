import { injectStore } from '@authup/client-web-kit';
import {
    getCurrentInstance,
    onBeforeUnmount,
    reactive,
    ref,
} from 'vue';
import { AssistantRoute } from '../shared/constants';
import { createEventParser } from '../shared/sse';
import type {
    AssistantEvent,
    AssistantMode,
    IChatRequest,
    IQueryCard,
    ResultCard,
    UseCase,
} from '../shared/types';
import type {
    AssistantCard,
    IAssistantMessage,
} from './types';

const HTTP_ERROR_MESSAGES: Record<number, string> = {
    401: 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.',
    403: 'Sie haben keine Berechtigung, den Assistenten zu verwenden.',
    404: 'Der Assistent ist derzeit nicht verfügbar.',
    409: 'Die vorige Antwort läuft noch. Bitte warten Sie, bis sie fertig ist.',
    429: 'Das Anfragelimit wurde erreicht. Bitte versuchen Sie es in einer Minute erneut.',
    503: 'Der Assistent ist vorübergehend nicht verfügbar. Bitte versuchen Sie es später erneut.',
};

const DEFAULT_ERROR_MESSAGE = 'Die Anfrage konnte nicht verarbeitet werden. Bitte versuchen Sie es erneut.';
const CARE_FORBIDDEN_MESSAGE = 'Der Versorgungsmodus ist nicht verfügbar. Wechseln Sie zu Forschung.';
const SERVER_MESSAGE_MAX_LENGTH = 300;
const ABORTED_NOTICE = 'Abgebrochen.';
const INTERRUPTED_NOTICE = 'Verbindung unterbrochen. Bitte stellen Sie die Frage erneut.';

function isQueryCard(card: AssistantCard): card is IQueryCard {
    return !('kind' in card);
}

// Views of one query can share handle, view and title (survival tables by grouping), so only an identical card is a repeat.
function isSameResult(card: ResultCard, other: ResultCard) {
    return JSON.stringify(card) === JSON.stringify(other);
}

// h3 errors carry `message`; without one it repeats `statusMessage` ("Forbidden"), which is not worth showing.
async function readServerMessage(response: Response): Promise<string | undefined> {
    try {
        const body = await response.json() as { message?: unknown; statusMessage?: unknown } | null;
        const message = typeof body?.message === 'string' ? body.message.trim() : '';

        return message && message !== body?.statusMessage ? message.slice(0, SERVER_MESSAGE_MAX_LENGTH) : undefined;
    } catch {
        return undefined;
    }
}

export function useAssistantChat() {
    const store = injectStore();
    const messages = ref<IAssistantMessage[]>([]);
    const busy = ref(false);
    const conversationId = ref<string>();
    const selectedUseCase = ref<UseCase>('mtb');
    const selectedMode = ref<AssistantMode>('research');
    let controller: AbortController | undefined;
    let nextMessageId = 0;

    const createMessage = (role: IAssistantMessage['role'], text = ''): IAssistantMessage => ({
        id: `message-${++nextMessageId}`,
        role,
        text,
        steps: [],
        cards: [],
        unverifiedNumbers: [],
    });

    // A later turn that touches a live DIP session re-emits its card with a new expiresAt: refresh the card where it is shown.
    const replaceEarlierQueryCard = (card: IQueryCard) => {
        if (!card.queryId) {
            return false;
        }

        for (const message of messages.value) {
            const index = message.cards.findIndex((item) => isQueryCard(item) && item.handle === card.handle && item.queryId === card.queryId);

            if (index !== -1) {
                message.cards.splice(index, 1, card);

                return true;
            }
        }

        return false;
    };

    const applyEvent = (message: IAssistantMessage, event: AssistantEvent) => {
        switch (event.type) {
            case 'conversation':
                conversationId.value = event.conversationId;

                break;
            case 'step': {
                const index = message.steps.findIndex((step) => step.id === event.step.id);

                if (index === -1) {
                    message.steps.push(event.step);
                } else {
                    message.steps.splice(index, 1, event.step);
                }

                break;
            }
            case 'query': {
                const index = message.cards.findIndex((card) => isQueryCard(card) && card.handle === event.card.handle);

                if (index !== -1) {
                    message.cards.splice(index, 1, event.card);
                } else if (!replaceEarlierQueryCard(event.card)) {
                    message.cards.push(event.card);
                }

                break;
            }
            case 'result': {
                const index = message.cards.findIndex((card) => !isQueryCard(card) && isSameResult(card, event.card));

                if (index === -1) {
                    message.cards.push(event.card);
                } else {
                    message.cards.splice(index, 1, event.card);
                }

                break;
            }
            case 'answer':
                message.text = event.text;
                message.unverifiedNumbers = event.unverifiedNumbers;
                message.turn = event.turn;

                break;
            case 'error':
                message.error = event.message;
                message.errorCode = event.code;

                break;
            case 'done':
                message.model = event.model;
                message.durationMs = event.durationMs;

                break;
        }
    };

    const abort = () => {
        controller?.abort();
        controller = undefined;
        busy.value = false;
    };

    const reset = () => {
        abort();
        messages.value = [];
        conversationId.value = undefined;
    };

    const send = async (input: string) => {
        const text = input.trim();

        if (!text || busy.value) {
            return;
        }

        const userMessage = createMessage('user', text);
        // Events must go through the reactive proxy; the array stores the raw object, so mutating that would not render.
        const assistantMessage = reactive(createMessage('assistant'));

        messages.value.push(userMessage, assistantMessage);
        busy.value = true;
        controller = new AbortController();

        const currentController = controller;
        const request: IChatRequest = {
            useCase: selectedUseCase.value,
            mode: selectedMode.value,
            message: text,
            ...(conversationId.value ? { conversationId: conversationId.value } : {}),
        };
        let answered = false;
        const parse = createEventParser((event) => {
            answered ||= event.type === 'answer' || event.type === 'error';
            applyEvent(assistantMessage, event);
        });

        try {
            const response = await fetch(AssistantRoute.CHAT, {
                method: 'POST',
                headers: {
                    accept: 'text/event-stream, application/json',
                    authorization: `Bearer ${store.accessToken}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify(request),
                signal: currentController.signal,
            });

            if (!response.ok) {
                // A care-mode 403 or 503 means the mode, not the assistant, is unavailable (site switch, missing
                // permission, unwritable access log, demo configuration); the server says which.
                const careBlocked = request.mode === 'care' && (response.status === 403 || response.status === 503);
                const serverMessage = careBlocked ? await readServerMessage(response) : undefined;

                assistantMessage.error = serverMessage ?? (response.status === 403 && request.mode === 'care' ?
                    CARE_FORBIDDEN_MESSAGE :
                    HTTP_ERROR_MESSAGES[response.status] ?? DEFAULT_ERROR_MESSAGE);

                return;
            }

            if (!response.body) {
                assistantMessage.error = DEFAULT_ERROR_MESSAGE;

                return;
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();

            while (true) {
                const { done, value } = await reader.read();

                if (done) {
                    break;
                }

                parse(decoder.decode(value, { stream: true }));
            }

            parse(decoder.decode());

            if (!answered) {
                assistantMessage.notice = INTERRUPTED_NOTICE;
            }
        } catch (error) {
            if ((error as { name?: string })?.name !== 'AbortError') {
                assistantMessage.error = DEFAULT_ERROR_MESSAGE;
            } else if (!answered) {
                assistantMessage.notice = ABORTED_NOTICE;
            }
        } finally {
            for (const step of assistantMessage.steps) {
                if (step.status === 'running') {
                    step.status = 'aborted';
                    step.summary ??= 'Abgebrochen';
                }
            }

            if (controller === currentController) {
                controller = undefined;
                busy.value = false;
            }
        }
    };

    if (getCurrentInstance()) {
        onBeforeUnmount(abort);
    }

    return {
        messages,
        busy,
        conversationId,
        selectedUseCase,
        selectedMode,
        useCase: selectedUseCase,
        send,
        sendMessage: send,
        abort,
        reset,
    };
}
