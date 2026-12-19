// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    createApp,
    send,
    setResponseStatus,
    toNodeListener,
} from 'h3';
import {
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { getConversationStore } from '../../../src/runtime/server/agent/store';
import type { IAuditEntry } from '../../../src/runtime/server/agent/types';
import chatHandler from '../../../src/runtime/server/chat.post';
import feedbackHandler from '../../../src/runtime/server/feedback.post';
import type {
    IAssistantUser,
    IModelProvider,
    ModelMessage,
} from '../../../src/runtime/server/types';
import { createEventParser } from '../../../src/runtime/shared/sse';
import type { AssistantEvent } from '../../../src/runtime/shared/types';

const state = vi.hoisted(() => ({
    runtimeConfig: {} as Record<string, any>,
    users: {} as Record<string, IAssistantUser>,
    provider: undefined as IModelProvider | undefined,
}));

vi.mock('nitropack/runtime', () => ({ useRuntimeConfig: () => state.runtimeConfig }));

vi.mock('../../../src/runtime/server/agent/introspect', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    getTokenIntrospector: () => ({ introspect: async (_config: unknown, token: string) => state.users[token] ?? null }),
}));

vi.mock('../../../src/runtime/server/providers', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    createProvider: () => state.provider,
}));

const ALL_PERMISSIONS = ['mtb_query_submit', 'mtb_result_summary_read', 'rd_query_submit', 'rd_result_summary_read'];

let server: Server;
let baseURL = '';
let auditDir = '';
let auditFile = '';

function addUser(token: string, permissions = ALL_PERMISSIONS): IAssistantUser {
    const user = {
        id: `user-${token}`,
        name: token,
        permissions,
    };

    state.users[token] = user;

    return user;
}

function answering(text = 'Antwort.') {
    const seen: ModelMessage[][] = [];

    state.provider = {
        id: 'test',
        next: async (request) => {
            seen.push(request.messages);

            return { type: 'answer', text };
        },
    };

    return seen;
}

function post(path: string, token: string, body: unknown, signal?: AbortSignal) {
    return fetch(`${baseURL}${path}`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
    });
}

async function readEvents(response: Response): Promise<AssistantEvent[]> {
    const events: AssistantEvent[] = [];

    createEventParser((e) => {
        events.push(e);
    })(await response.text());

    return events;
}

async function auditEntries(): Promise<IAuditEntry[]> {
    const text = await readFile(auditFile, 'utf8').catch(() => '');

    return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as IAuditEntry);
}

beforeAll(async () => {
    auditDir = await mkdtemp(join(tmpdir(), 'assistant-routes-'));
    auditFile = join(auditDir, 'audit.jsonl');
    state.runtimeConfig = {
        assistant: {
            provider: 'fake',
            profile: 'demo',
            auditFile,
            rateLimitPerMinute: 1000,
        },
        public: {
            assistantEnabled: true,
            apiUrl: 'http://127.0.0.1:9/',
            authupUrl: 'http://127.0.0.1:9/',
        },
    };

    // Like Nitro's error handler: the body carries the error message.
    const app = createApp({
        onError: (error, event) => {
            setResponseStatus(event, error.statusCode, error.statusMessage);

            return send(event, JSON.stringify({ statusCode: error.statusCode, message: error.message }), 'application/json');
        },
    });

    app.use('/chat', chatHandler);
    app.use('/feedback', feedbackHandler);
    server = createServer(toNodeListener(app));

    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });

    baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
    await new Promise((resolve) => {
        server.close(resolve);
    });
    await rm(auditDir, { recursive: true, force: true });
});

describe('POST chat', () => {
    it('refuses a user who may submit queries but not read their results', async () => {
        addUser('submit-only', ['mtb_query_submit']);

        const seen = answering();
        const response = await post('/chat', 'submit-only', { useCase: 'mtb', message: 'Wie viele Patienten gibt es?' });
        const body = await response.json() as { message: string };

        expect(response.status).toBe(403);
        expect(body.message).toContain('Ihnen fehlt die Berechtigung');
        expect(body.message).toContain('mtb_result_summary_read');
        expect(seen).toHaveLength(0);
    });

    it('starts a new conversation when the conversation id belongs to another use case', async () => {
        addUser('switcher');

        const seen = answering();
        const first = await readEvents(await post('/chat', 'switcher', { useCase: 'mtb', message: 'Erste Frage' }));
        const firstId = first.find((e) => e.type === 'conversation');

        expect(firstId?.type).toBe('conversation');

        const conversationId = firstId?.type === 'conversation' ? firstId.conversationId : '';
        const second = await readEvents(await post('/chat', 'switcher', {
            useCase: 'rd',
            message: 'Zweite Frage',
            conversationId,
        }));
        const secondId = second.find((e) => e.type === 'conversation');

        expect(secondId?.type === 'conversation' ? secondId.conversationId : conversationId).not.toBe(conversationId);
        expect(seen[1]).toEqual([{ role: 'user', content: 'Zweite Frage' }]);

        // The same use case continues the conversation.
        const third = await readEvents(await post('/chat', 'switcher', {
            useCase: 'mtb',
            message: 'Dritte Frage',
            conversationId,
        }));

        expect(third.some((e) => e.type === 'conversation')).toBe(false);
        expect(seen[2]).toHaveLength(3);
    });

    it('cancels the turn when the client disconnects', async () => {
        const user = addUser('leaver');
        let sawAbort = false;

        state.provider = {
            id: 'test',
            next: (request) => new Promise((resolve, reject) => {
                const timer = setTimeout(() => resolve({ type: 'answer', text: 'Antwort, die niemand liest.' }), 1500);

                request.signal?.addEventListener('abort', () => {
                    clearTimeout(timer);
                    sawAbort = true;
                    reject(new Error('aborted'));
                }, { once: true });
            }),
        };

        const client = new AbortController();
        const response = await post('/chat', 'leaver', { useCase: 'mtb', message: 'Frage' }, client.signal);
        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let started: AssistantEvent | undefined;
        const parse = createEventParser((e) => {
            started ??= e.type === 'conversation' ? e : undefined;
        });

        while (!started) {
            const { value } = await reader.read();

            parse(decoder.decode(value, { stream: true }));
        }

        const conversationId = started?.type === 'conversation' ? started.conversationId : '';
        const conversation = getConversationStore().get(conversationId, user.id);

        client.abort();

        await vi.waitFor(() => {
            expect(conversation?.running).toBe(false);
        }, { timeout: 5000 });

        expect(sawAbort).toBe(true);
        expect(conversation?.messages).toEqual([]);
        expect(conversation?.turns).toBe(0);

        const entry = (await auditEntries()).find((e) => e.type === 'turn' && e.conversationId === conversationId);

        expect(entry?.cancelled).toBe(true);

        // The conversation is free for the next question.
        answering();

        const next = await post('/chat', 'leaver', {
            useCase: 'mtb',
            message: 'Neue Frage',
            conversationId,
        });

        expect(next.status).toBe(200);
        await next.text();
    });
});

describe('POST feedback', () => {
    function conversationWithTurns(token: string, turns: number) {
        const user = addUser(token);
        const conversation = getConversationStore().create(user.id, 'mtb');

        conversation.turns = turns;

        return conversation;
    }

    it('accepts a rating for an answered turn only', async () => {
        const conversation = conversationWithTurns('rater', 1);
        const ok = await post('/feedback', 'rater', {
            conversationId: conversation.id,
            turn: 1,
            rating: 'up',
        });
        const unknown = await post('/feedback', 'rater', {
            conversationId: conversation.id,
            turn: 2,
            rating: 'up',
        });

        expect(ok.status).toBe(204);
        expect(unknown.status).toBe(400);
    });

    it('refuses a comment over 2000 characters', async () => {
        const conversation = conversationWithTurns('writer', 1);
        const tooLong = await post('/feedback', 'writer', {
            conversationId: conversation.id,
            turn: 1,
            rating: 'down',
            comment: 'x'.repeat(2001),
        });
        const longest = await post('/feedback', 'writer', {
            conversationId: conversation.id,
            turn: 1,
            rating: 'down',
            comment: 'x'.repeat(2000),
        });

        expect(tooLong.status).toBe(400);
        expect(longest.status).toBe(204);
    });

    it('applies the rate limit', async () => {
        const conversation = conversationWithTurns('spammer', 1);
        const body = {
            conversationId: conversation.id,
            turn: 1,
            rating: 'up',
        };

        state.runtimeConfig.assistant.rateLimitPerMinute = 2;

        try {
            const statuses: number[] = [];

            for (let i = 0; i < 3; i++) {
                statuses.push((await post('/feedback', 'spammer', body)).status);
            }

            expect(statuses).toEqual([204, 204, 429]);
        } finally {
            state.runtimeConfig.assistant.rateLimitPerMinute = 1000;
        }
    });
});
