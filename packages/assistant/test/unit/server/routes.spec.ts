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
import mtbRecord from '../../fixtures/mtb/patient-record.json';
import { getConversationStore } from '../../../src/runtime/server/agent/store';
import type { IAuditEntry } from '../../../src/runtime/server/agent/types';
import chatHandler from '../../../src/runtime/server/chat.post';
import type * as DipModule from '../../../src/runtime/server/dip';
import feedbackHandler from '../../../src/runtime/server/feedback.post';
import type {
    IAssistantUser,
    IDipClient,
    IDipClientOptions,
    IModelProvider,
    IModelRequest,
    ModelDecision,
    ModelMessage,
} from '../../../src/runtime/server/types';
import { createEventParser } from '../../../src/runtime/shared/sse';
import type { AssistantEvent } from '../../../src/runtime/shared/types';
import { createFakeDip } from './tools/fake';

const state = vi.hoisted(() => ({
    runtimeConfig: {} as Record<string, any>,
    users: {} as Record<string, IAssistantUser>,
    provider: undefined as IModelProvider | undefined,
    dip: undefined as IDipClient | undefined,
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

vi.mock('../../../src/runtime/server/dip', async (importOriginal) => {
    const original = await importOriginal<typeof DipModule>();

    return {
        ...original,
        createDipClient: (options: IDipClientOptions) => state.dip ?? original.createDipClient(options),
    };
});

const ALL_PERMISSIONS = ['mtb_query_submit', 'mtb_result_summary_read', 'rd_query_submit', 'rd_result_summary_read'];
const MTB_CARE = ['mtb_patient_record_read', 'mtb_patient_directory_read'];
const RD_CARE = ['rd_patient_record_read', 'rd_patient_directory_read'];
const PATIENT_TOOLS = ['find_patient', 'get_patient_record', 'find_similar_patients'];
const PSEUDONYM = '0006a8c9-7718-54b1-a878-2c96205a6499';

interface ISeenRequest {
    messages: ModelMessage[];
    tools: string[];
    system: string;
}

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

function record(request: IModelRequest): ISeenRequest {
    return {
        messages: request.messages,
        tools: request.tools.map((tool) => tool.name),
        system: request.system,
    };
}

function answering(text = 'Antwort.') {
    const seen: ISeenRequest[] = [];

    state.provider = {
        id: 'test',
        next: async (request) => {
            seen.push(record(request));

            return { type: 'answer', text };
        },
    };

    return seen;
}

/** A provider that makes these decisions in order, one per model call. */
function scripted(decisions: ModelDecision[]) {
    const seen: ISeenRequest[] = [];

    state.provider = {
        id: 'test',
        next: async (request) => {
            seen.push(record(request));

            return decisions[seen.length - 1] ?? { type: 'answer', text: 'Fertig.' };
        },
    };

    return seen;
}

async function withCareMode<T>(run: () => Promise<T>): Promise<T> {
    state.runtimeConfig.public.assistantCareMode = true;

    try {
        return await run();
    } finally {
        state.runtimeConfig.public.assistantCareMode = false;
    }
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
            careModeDemo: true,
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
        expect(seen[1]?.messages).toEqual([{ role: 'user', content: 'Zweite Frage' }]);

        // The same use case continues the conversation.
        const third = await readEvents(await post('/chat', 'switcher', {
            useCase: 'mtb',
            message: 'Dritte Frage',
            conversationId,
        }));

        expect(third.some((e) => e.type === 'conversation')).toBe(false);
        expect(seen[2]?.messages).toHaveLength(3);
    });

    it('refuses the care mode unless the site enables it and the user holds the record and directory permissions', async () => {
        const care = ['mtb_patient_record_read', 'mtb_patient_directory_read'];

        addUser('carer', [...ALL_PERMISSIONS, ...care]);
        addUser('half-carer', [...ALL_PERMISSIONS, 'mtb_patient_record_read']);

        const seen = answering();
        const off = await post('/chat', 'carer', {
            useCase: 'mtb', 
            mode: 'care', 
            message: 'Fasse 2DZWYQ zusammen.', 
        });

        expect(off.status).toBe(403);
        expect((await off.json() as { message: string }).message).toContain('Versorgungsmodus');

        state.runtimeConfig.public.assistantCareMode = true;

        try {
            const half = await post('/chat', 'half-carer', {
                useCase: 'mtb', 
                mode: 'care', 
                message: 'Fasse 2DZWYQ zusammen.', 
            });

            expect(half.status).toBe(403);
            expect((await half.json() as { message: string }).message).toContain('mtb_patient_directory_read');
            expect(seen).toHaveLength(0);

            const ok = await readEvents(await post('/chat', 'carer', {
                useCase: 'mtb', 
                mode: 'care', 
                message: 'Fasse 2DZWYQ zusammen.', 
            }));

            expect(ok.some((e) => e.type === 'answer')).toBe(true);
        } finally {
            state.runtimeConfig.public.assistantCareMode = false;
        }

        const entry = (await auditEntries()).find((e) => e.userId === 'user-carer' && e.type === 'turn');

        expect(entry?.mode).toBe('care');
        expect(entry?.patients).toEqual({});
    });

    it('refuses care mode without the record permission, and checks the RD permissions for RD', async () => {
        addUser('no-record', [...ALL_PERMISSIONS, 'mtb_patient_directory_read']);
        addUser('mtb-carer-in-rd', [...ALL_PERMISSIONS, ...MTB_CARE]);
        addUser('rd-carer', [...ALL_PERMISSIONS, ...RD_CARE]);

        const seen = answering();

        await withCareMode(async () => {
            const noRecord = await post('/chat', 'no-record', {
                useCase: 'mtb',
                mode: 'care',
                message: 'Fasse K4M2PQ zusammen.',
            });

            expect(noRecord.status).toBe(403);
            expect((await noRecord.json() as { message: string }).message).toContain('mtb_patient_record_read');

            const wrongUseCase = await post('/chat', 'mtb-carer-in-rd', {
                useCase: 'rd',
                mode: 'care',
                message: 'Fasse K4M2PQ zusammen.',
            });
            const { message } = (await wrongUseCase.json() as { message: string });

            expect(wrongUseCase.status).toBe(403);
            expect(message).toContain('rd_patient_record_read');
            expect(message).toContain('rd_patient_directory_read');
            expect(seen).toHaveLength(0);

            const rd = await readEvents(await post('/chat', 'rd-carer', {
                useCase: 'rd',
                mode: 'care',
                message: 'Fasse K4M2PQ zusammen.',
            }));

            expect(rd.some((e) => e.type === 'answer')).toBe(true);
            expect(seen[0]?.tools).toContain('get_patient_record');
        });
    });

    it('offers the patient tools only in care mode, and similarity only with its permission', async () => {
        addUser('tools-all', [...ALL_PERMISSIONS, ...MTB_CARE, 'mtb_similarity_search']);
        addUser('tools-no-similarity', [...ALL_PERMISSIONS, ...MTB_CARE]);

        const seen = answering();

        await withCareMode(async () => {
            const ask = (token: string, mode: string) => post('/chat', token, {
                useCase: 'mtb',
                mode,
                message: 'Frage',
            }).then(readEvents);

            await ask('tools-all', 'research');
            await ask('tools-no-similarity', 'care');
            await ask('tools-all', 'care');
        });

        const [research, care, similarity] = seen;

        expect(research?.tools).toContain('run_query');

        for (const name of PATIENT_TOOLS) {
            expect(research?.tools).not.toContain(name);
        }

        expect(research?.system).not.toContain('care mode');
        expect(care?.tools).toEqual(expect.arrayContaining(['find_patient', 'get_patient_record']));
        expect(care?.tools).not.toContain('find_similar_patients');
        expect(care?.system).toContain('care mode');
        expect(similarity?.tools).toEqual(expect.arrayContaining(PATIENT_TOOLS));
    });

    it('logs each patient access before the read and the pseudonyms in the care turn line only', async () => {
        addUser('auditor', [...ALL_PERMISSIONS, ...MTB_CARE]);
        addUser('researcher');

        /** The auditor's audit lines at the time of each DIP call. */
        const logged: (string | undefined)[][] = [];
        const { dip, calls } = createFakeDip(async ({ method, path }) => {
            logged.push((await auditEntries()).filter((e) => e.userId === 'user-auditor').map((e) => e.tool));

            if (method === 'POST' && path === 'mtb/queries') {
                return { id: 's1' };
            }

            if (path.endsWith('patient-directory:lookup')) {
                return {
                    size: 1,
                    entries: [{
                        id: PSEUDONYM,
                        gender: { code: 'female', display: 'Weiblich' },
                        age: { value: 58, unit: 'Years' },
                        shortId: 'K4M2PQ',
                    }],
                };
            }

            return method === 'GET' ? mtbRecord : undefined;
        });
        const seen = scripted([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'find_patient', 
                    arguments: { id: 'K4M2PQ' }, 
                }], 
            },
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c2', 
                    name: 'get_patient_record', 
                    arguments: { patient: 'p1' }, 
                }], 
            },
            { type: 'answer', text: 'Zusammenfassung.' },
        ]);

        state.dip = dip;

        try {
            const events = await withCareMode(async () => readEvents(await post('/chat', 'auditor', {
                useCase: 'mtb',
                mode: 'care',
                message: 'Fasse K4M2PQ zusammen.',
            })));

            expect(events.find((e) => e.type === 'answer')).toMatchObject({ text: 'Zusammenfassung.' });
        } finally {
            state.dip = undefined;
        }

        expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
            'POST mtb/queries',
            'POST mtb/queries/s1/patient-directory:lookup',
            `GET mtb/queries/s1/patient-record/${PSEUDONYM}`,
        ]);
        expect(logged).toEqual([
            ['find_patient'],
            ['find_patient'],
            ['find_patient', 'get_patient_record'],
        ]);
        expect(JSON.stringify(seen.map((request) => request.messages))).not.toContain(PSEUDONYM);

        const mine = (await auditEntries()).filter((e) => e.userId === 'user-auditor');
        const conversationId = mine[0]?.conversationId;

        expect(mine.map((e) => [e.type, e.tool])).toEqual([
            ['access', 'find_patient'],
            ['access', 'get_patient_record'],
            ['turn', undefined],
        ]);
        expect(mine[0]).toMatchObject({
            useCase: 'mtb', 
            mode: 'care', 
            turn: 1, 
            lookup: 'K4M2PQ', 
        });
        expect(mine[0]?.patients).toEqual({});
        expect(mine[1]).toMatchObject({ conversationId, turn: 1 });
        expect(mine[1]?.patients).toEqual({ p1: PSEUDONYM });
        expect(mine[2]?.patients).toEqual({ p1: PSEUDONYM });

        answering();
        await readEvents(await post('/chat', 'researcher', { useCase: 'mtb', message: 'Wie viele?' }));

        const research = (await auditEntries()).filter((e) => e.type === 'turn' && e.mode === 'research');

        expect(research.length).toBeGreaterThan(0);

        for (const entry of research) {
            expect(entry).not.toHaveProperty('patients');
        }
    });

    it('closes only care mode in the demo profile without the switch for synthetic data', async () => {
        addUser('demo-carer', [...ALL_PERMISSIONS, ...MTB_CARE]);

        const seen = scripted([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'describe_data', 
                    arguments: {}, 
                }], 
            },
            { type: 'answer', text: 'Antwort.' },
        ]);

        state.runtimeConfig.assistant.careModeDemo = false;

        try {
            await withCareMode(async () => {
                const care = await post('/chat', 'demo-carer', {
                    useCase: 'mtb',
                    mode: 'care',
                    message: 'Fasse K4M2PQ zusammen.',
                });

                expect(care.status).toBe(503);
                expect((await care.json() as { message: string }).message).toContain('NUXT_ASSISTANT_CARE_MODE_DEMO');
                expect(seen).toHaveLength(0);

                const research = await readEvents(await post('/chat', 'demo-carer', { useCase: 'mtb', message: 'Wie viele?' }));

                expect(research.some((e) => e.type === 'answer')).toBe(true);
            });
        } finally {
            state.runtimeConfig.assistant.careModeDemo = true;
        }

        // describe_data does not point research users to a care mode that is closed.
        const described = JSON.stringify(seen[1]?.messages);

        expect(described).toContain('single-patient questions and treatment recommendations cannot be answered');
        expect(described).not.toContain('care-mode tools');
    });

    it('closes care mode with 503 while the audit file is not writable', async () => {
        addUser('blocked-carer', [...ALL_PERMISSIONS, ...MTB_CARE]);

        const seen = answering();

        for (const unwritable of [join(auditDir, 'missing', 'audit.jsonl'), auditDir]) {
            state.runtimeConfig.assistant.auditFile = unwritable;

            try {
                const response = await withCareMode(() => post('/chat', 'blocked-carer', {
                    useCase: 'mtb',
                    mode: 'care',
                    message: 'Fasse K4M2PQ zusammen.',
                }));

                expect(response.status).toBe(503);
                expect((await response.json() as { message: string }).message)
                    .toBe('Das Zugriffsprotokoll ist nicht beschreibbar; der Versorgungsmodus ist gesperrt.');
            } finally {
                state.runtimeConfig.assistant.auditFile = auditFile;
            }
        }

        expect(seen).toHaveLength(0);
    });

    it('starts a new conversation when the mode changes', async () => {
        addUser('mode-switcher', [...ALL_PERMISSIONS, 'mtb_patient_record_read', 'mtb_patient_directory_read']);
        state.runtimeConfig.public.assistantCareMode = true;

        try {
            const seen = answering();
            const first = await readEvents(await post('/chat', 'mode-switcher', { useCase: 'mtb', message: 'Erste Frage' }));
            const { conversationId } = (first.find((e) => e.type === 'conversation') as { conversationId: string });
            const second = await readEvents(await post('/chat', 'mode-switcher', {
                useCase: 'mtb',
                mode: 'care',
                message: 'Zweite Frage',
                conversationId,
            }));

            expect(second.some((e) => e.type === 'conversation')).toBe(true);
            expect(seen[1]?.messages).toEqual([{ role: 'user', content: 'Zweite Frage' }]);
        } finally {
            state.runtimeConfig.public.assistantCareMode = false;
        }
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
        // The attempt's number, like its access lines, not the count of answered turns.
        expect(entry?.turn).toBe(1);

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
