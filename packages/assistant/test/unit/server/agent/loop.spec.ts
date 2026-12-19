// @vitest-environment node
import { 
    describe, 
    expect, 
    it, 
    vi, 
} from 'vitest';
import { z } from 'zod';
import { runTurn } from '../../../../src/runtime/server/agent/loop';
import { DipError, ToolError } from '../../../../src/runtime/server/errors';
import { createFakeProvider } from '../../../../src/runtime/server/providers/fake';
import { createCannotAnswerTool } from '../../../../src/runtime/server/tools/cannot-answer';
import { createRunQueryTool } from '../../../../src/runtime/server/tools/run-query';
import type { IConversation } from '../../../../src/runtime/server/agent/types';
import type {
    IAssistantConfig,
    IAssistantUser,
    IDipClient,
    IModelRequest,
    ITool,
    IToolContext,
} from '../../../../src/runtime/server/types';
import type { AssistantEvent, UseCase } from '../../../../src/runtime/shared/types';

function config(overrides: Partial<IAssistantConfig> = {}): IAssistantConfig {
    return {
        enabled: true,
        profile: 'demo',
        provider: 'fake',
        model: 'fake',
        effort: 'medium',
        endpoint: '',
        apiKey: '',
        allowedHosts: [],
        codexBin: 'codex',
        codexHome: '',
        claudeBin: 'claude',
        auditFile: '',
        maxSteps: 8,
        stepTimeoutMs: 90_000,
        dipTimeoutMs: 30_000,
        rateLimitPerMinute: 10,
        apiUrl: 'http://api/',
        authupUrl: 'http://authup/',
        ...overrides,
    };
}

const user: IAssistantUser = {
    id: 'user-1', 
    name: 'Test', 
    permissions: ['mtb_query_submit'], 
};

const dip: IDipClient = {
    get: async () => ({}),
    post: async () => ({}),
    put: async () => ({}),
    delete: async () => ({}),
};

function conversation(overrides: Partial<IConversation> = {}): IConversation {
    return {
        id: 'conv-1',
        userId: 'user-1',
        useCase: 'mtb',
        messages: [],
        state: { queries: {}, nextHandle: 1 },
        turns: 0,
        updatedAt: Date.now(),
        running: true,
        ...overrides,
    };
}

/** A fake tool that counts patients for a code. */
function countTool(result: unknown = { count: 42 }): ITool {
    return {
        name: 'count_patients',
        description: 'Counts patients for a code.',
        label: 'Patienten zählen',
        schema: z.object({ code: z.string() }),
        run: async (_ctx: IToolContext, args: { code: string }) => ({ ...result as object, code: args.code }),
        summarize: (r) => `${(r as { count: number }).count} Treffer`,
    };
}

function collectEvents(): { events: AssistantEvent[]; emit: (e: AssistantEvent) => void } {
    const events: AssistantEvent[] = [];

    return {
        events,
        emit: (e) => {
            events.push(e);
        },
    };
}

describe('runTurn', () => {
    it('answers after two tool steps, with events in the right order', async () => {
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C34' }, 
                }], 
            },
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c2', 
                    name: 'count_patients', 
                    arguments: { code: 'C34.1' }, 
                }], 
            },
            { type: 'answer', text: 'Es gibt 42 Patienten mit C34.' },
        ]);
        const { events, emit } = collectEvents();
        const conv = conversation();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool({ count: 42 })],
            user,
            useCase: 'mtb',
            conversation: conv,
            message: 'Wie viele Patienten mit C34?',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const types = events.map((e) => e.type);

        // step(running), step(ok), step(running), step(ok), answer, done
        expect(types).toEqual(['step', 'step', 'step', 'step', 'answer', 'done']);

        const steps = events.filter((e) => e.type === 'step');

        expect(steps[0]).toMatchObject({ step: { id: 'c1', status: 'running' } });
        expect(steps[1]).toMatchObject({
            step: {
                id: 'c1', 
                status: 'ok', 
                summary: '42 Treffer', 
            }, 
        });
        expect(steps[2]).toMatchObject({ step: { id: 'c2', status: 'running' } });
        expect(steps[3]).toMatchObject({ step: { id: 'c2', status: 'ok' } });

        const answer = events.find((e) => e.type === 'answer');

        expect(answer).toMatchObject({
            type: 'answer', 
            text: 'Es gibt 42 Patienten mit C34.', 
            turn: 1, 
            unverifiedNumbers: [], 
        });

        const done = events.find((e) => e.type === 'done');

        expect(done).toMatchObject({
            type: 'done', 
            model: 'fake', 
            steps: 3, 
        });
        expect(conv.turns).toBe(1);
        expect(conv.messages).toHaveLength(2);
        expect(conv.messages[0]).toEqual({ role: 'user', content: 'Wie viele Patienten mit C34?' });
        expect(conv.messages[1]?.role).toBe('assistant');
    });

    it('invalid arguments produce an error result, then the model recovers', async () => {
        const provider = createFakeProvider([
            // First call has wrong arguments (missing 'code').
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { wrong: true }, 
                }], 
            },
            { type: 'answer', text: 'Entschuldigung, das hat nicht funktioniert.' },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const steps = events.filter((e) => e.type === 'step');

        expect(steps[0]).toMatchObject({ step: { status: 'running' } });
        expect(steps[1]).toMatchObject({ step: { status: 'error' } });

        // The model saw the error and recovered with an answer.
        expect(events.some((e) => e.type === 'answer')).toBe(true);
        expect(events.some((e) => e.type === 'done')).toBe(true);
    });

    it('an unknown tool yields an error result', async () => {
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'nonexistent_tool', 
                    arguments: {}, 
                }], 
            },
            { type: 'answer', text: 'Das Werkzeug existiert nicht.' },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const steps = events.filter((e) => e.type === 'step');

        expect(steps[1]).toMatchObject({ step: { status: 'error', summary: expect.stringContaining('Unknown tool') } });
    });

    it('a ToolError becomes an error result with its message', async () => {
        const throwingTool: ITool = {
            name: 'count_patients',
            description: 'Counts.',
            label: 'Zählen',
            schema: z.object({ code: z.string() }),
            run: async () => {
                throw new ToolError('Code C99 is not in the catalog.');
            },
        };
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C99' }, 
                }], 
            },
            { type: 'answer', text: 'Der Code ist unbekannt.' },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [throwingTool],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const steps = events.filter((e) => e.type === 'step');

        expect(steps[1]).toMatchObject({ step: { status: 'error', summary: 'Code C99 is not in the catalog.' } });
    });

    it('an unexpected tool error becomes "internal error" and is logged', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const throwingTool: ITool = {
            name: 'count_patients',
            description: 'Counts.',
            label: 'Zählen',
            schema: z.object({ code: z.string() }),
            run: async () => {
                throw new Error('database exploded');
            },
        };
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C34' }, 
                }], 
            },
            { type: 'answer', text: 'Fehler.' },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [throwingTool],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const steps = events.filter((e) => e.type === 'step');

        expect(steps[1]).toMatchObject({ step: { status: 'error', summary: 'internal error' } });
        expect(consoleSpy).toHaveBeenCalled();

        consoleSpy.mockRestore();
    });

    it('emits step_limit when the step limit is reached', async () => {
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C34' }, 
                }], 
            },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config({ maxSteps: 2 }),
            provider,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const error = events.find((e) => e.type === 'error');

        expect(error).toMatchObject({ type: 'error', code: 'step_limit' });

        const done = events.find((e) => e.type === 'done');

        expect(done).toBeDefined();
        expect(events.at(-1)?.type).toBe('done');
    });

    it('stops when the signal is aborted', async () => {
        const abortController = new AbortController();
        const provider = {
            id: 'fake',
            next: async () => {
                // Simulate a slow model call; abort while waiting.
                setTimeout(() => abortController.abort(), 10);
                await new Promise((resolve) => {
                    setTimeout(resolve, 50);
                });

                return { type: 'answer' as const, text: 'Should not reach here.' };
            },
        };
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: abortController.signal,
            dip,
        });

        // The turn ends with done, without an answer.
        expect(events.at(-1)?.type).toBe('done');
        expect(events.some((e) => e.type === 'answer')).toBe(false);
    });

    it('flags unverified numbers in the answer', async () => {
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C34' }, 
                }], 
            },
            { type: 'answer', text: 'Es gibt 42 Patienten, also 999 insgesamt.' },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool({ count: 42 })],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const answer = events.find((e) => e.type === 'answer');

        expect(answer).toMatchObject({
            type: 'answer',
            unverifiedNumbers: ['999'],
        });
    });

    it('reduces earlier turns to question and answer in the conversation', async () => {
        const conv = conversation();
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C34' }, 
                }], 
            },
            { type: 'answer', text: 'Erste Antwort: 42.' },
        ]);
        const { emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool({ count: 42 })],
            user,
            useCase: 'mtb',
            conversation: conv,
            message: 'Erste Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        // After turn 1: only user + assistant, no tool_calls or tool_result.
        expect(conv.messages).toHaveLength(2);
        expect(conv.messages.every((m) => m.role === 'user' || m.role === 'assistant')).toBe(true);

        // Turn 2.
        const provider2 = createFakeProvider([
            { type: 'answer', text: 'Zweite Antwort.' },
        ]);

        await runTurn({
            config: config(),
            provider: provider2,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conv,
            message: 'Zweite Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        expect(conv.messages).toHaveLength(4);
        expect(conv.messages.every((m) => m.role === 'user' || m.role === 'assistant')).toBe(true);
        expect(conv.turns).toBe(2);
    });

    it('lists known queries in the system prompt', async () => {
        let capturedSystem = '';
        const conv = conversation({
            state: {
                queries: {
                    q1: {
                        handle: 'q1',
                        useCase: 'mtb',
                        criteria: { statement: 'Patienten mit C34' },
                        queryId: 'abc-123',
                        count: 312,
                        updatedAt: Date.now(),
                    },
                },
                nextHandle: 2,
            },
        });
        const provider = createFakeProvider([
            (req) => {
                capturedSystem = req.system;

                return { type: 'answer', text: 'Siehe q1.' };
            },
        ]);
        const { emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conv,
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        expect(capturedSystem).toContain('MTB');
        expect(capturedSystem).toContain('q1');
        expect(capturedSystem).toContain('312');
    });

    it('retries once on invalid_output, then fails with internal', async () => {
        const { ModelError } = await import('../../../../src/runtime/server/errors');
        let callCount = 0;
        const provider = {
            id: 'fake',
            next: async () => {
                callCount++;

                throw new ModelError('invalid_output', 'bad output');
            },
        };
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        // One retry + the original call = 2 attempts, then internal error.
        expect(callCount).toBe(2);

        const error = events.find((e) => e.type === 'error');

        expect(error).toMatchObject({ type: 'error', code: 'internal' });
        expect(events.at(-1)?.type).toBe('done');
    });

    it('maps model timeout to model_timeout error', async () => {
        const { ModelError } = await import('../../../../src/runtime/server/errors');
        const provider = {
            id: 'fake',
            next: async () => {
                throw new ModelError('timeout', 'too slow');
            },
        };
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const error = events.find((e) => e.type === 'error');

        expect(error).toMatchObject({ type: 'error', code: 'model_timeout' });
        expect(events.at(-1)?.type).toBe('done');
    });

    it('maps model auth/network/rate_limit/config to model_unavailable', async () => {
        const { ModelError } = await import('../../../../src/runtime/server/errors');

        for (const kind of ['auth', 'rate_limit', 'network', 'config'] as const) {
            const provider = {
                id: 'fake',
                next: async () => {
                    throw new ModelError(kind, 'problem');
                },
            };
            const { events, emit } = collectEvents();

            await runTurn({
                config: config(),
                provider,
                tools: [],
                user,
                useCase: 'mtb',
                conversation: conversation(),
                message: 'Frage',
                emit,
                signal: new AbortController().signal,
                dip,
            });

            const error = events.find((e) => e.type === 'error');

            expect(error).toMatchObject({ type: 'error', code: 'model_unavailable' });
        }
    });

    it('emits and records at most 4 tool calls per step', async () => {
        let recordedCalls = 0;
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: Array.from({ length: 6 }, (_, i) => ({
                    id: `c${i}`,
                    name: 'count_patients',
                    arguments: { code: `C${i}` },
                })),
            },
            (req) => {
                const recorded = req.messages.find((m) => m.role === 'tool_calls');

                recordedCalls = recorded?.role === 'tool_calls' ? recorded.calls.length : -1;

                return { type: 'answer', text: 'Fertig.' };
            },
        ]);
        const { events, emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [countTool()],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        const runningSteps = events.filter((e) => e.type === 'step' && e.step.status === 'running');

        expect(runningSteps).toHaveLength(4);
        expect(recordedCalls).toBe(4);
    });

    it('cuts tool result content to 8 KB', async () => {
        const bigResult = { data: 'x'.repeat(10_000) };
        const bigTool: ITool = {
            name: 'count_patients',
            description: 'Counts.',
            label: 'Zählen',
            schema: z.object({ code: z.string() }),
            run: async () => bigResult,
        };
        let capturedContent = '';
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: 'c1', 
                    name: 'count_patients', 
                    arguments: { code: 'C34' }, 
                }], 
            },
            (req) => {
                const toolResult = req.messages.find((m) => m.role === 'tool_result');

                if (toolResult?.role === 'tool_result') {
                    capturedContent = toolResult.content;
                }

                return { type: 'answer', text: 'ok' };
            },
        ]);
        const { emit } = collectEvents();

        await runTurn({
            config: config(),
            provider,
            tools: [bigTool],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        expect(capturedContent.length).toBeLessThanOrEqual(8192);
    });

    /** Runs one turn and returns the events, the result and the tool_result contents the model saw. */
    async function turn(options: {
        script: Parameters<typeof createFakeProvider>[0];
        tools: ITool[];
        conv?: IConversation;
        signal?: AbortSignal;
        maxSteps?: number;
        useCase?: UseCase;
    }) {
        const { events, emit } = collectEvents();
        const toolResults: string[] = [];
        const requests: IModelRequest[] = [];
        const script = (options.script ?? []).map((entry) => (request: IModelRequest) => {
            requests.push(request);

            for (const m of request.messages) {
                if (m.role === 'tool_result' && !toolResults.includes(m.content)) {
                    toolResults.push(m.content);
                }
            }

            return typeof entry === 'function' ? entry(request) : entry;
        });
        const result = await runTurn({
            config: config({ maxSteps: options.maxSteps ?? 8 }),
            provider: createFakeProvider(script),
            tools: options.tools,
            user,
            useCase: options.useCase ?? 'mtb',
            conversation: options.conv ?? conversation(),
            message: 'Frage',
            emit,
            signal: options.signal ?? new AbortController().signal,
            dip,
        });

        return {
            events, 
            result, 
            toolResults, 
            requests, 
        };
    }

    function callStep(name: string, args: unknown, id = 'c1') {
        return {
            type: 'tool_calls' as const,
            calls: [{
                id, 
                name, 
                arguments: args, 
            }],
        };
    }

    it('sends an over-long tool result as valid, shortened JSON with truncated: true', async () => {
        const rows = Array.from({ length: 400 }, (_, i) => ({
            key: `K${i}`, 
            label: 'Zeile mit Umlauten äöü', 
            count: i, 
        }));
        const bigTool: ITool = {
            ...countTool(),
            run: async () => ({ handle: 'q1', rows }),
        };
        const { toolResults } = await turn({
            script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
            tools: [bigTool],
        });
        const content = toolResults[0] ?? '';
        const parsed = JSON.parse(content);

        expect(Buffer.byteLength(content, 'utf8')).toBeLessThanOrEqual(8192);
        expect(parsed.truncated).toBe(true);
        expect(parsed.handle).toBe('q1');
        expect(parsed.rows.length).toBeGreaterThan(0);
        expect(parsed.rows.length).toBeLessThan(400);
        expect(parsed.rows[0]).toEqual(rows[0]);
    });

    it('keeps a long multibyte string result within 8 KB of valid JSON', async () => {
        const bigTool: ITool = { ...countTool(), run: async () => ({ text: 'ä'.repeat(6000) }) };
        const { toolResults } = await turn({
            script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
            tools: [bigTool],
        });
        const content = toolResults[0] ?? '';

        expect(Buffer.byteLength(content, 'utf8')).toBeLessThanOrEqual(8192);
        expect(JSON.parse(content)).toMatchObject({ truncated: true, text: expect.stringMatching(/^ä+$/) });
    });

    it('gives the model the path of each invalid argument, also inside a union', async () => {
        const { toolResults, events } = await turn({
            script: [
                callStep('run_query', { criteria: { diagnoses: ['C34'], genes: { operator: 'AND', items: [{ gene: 'HGNC:6407' }] } } }),
                { type: 'answer', text: 'ok' },
            ],
            tools: [createRunQueryTool()],
        });
        const error = JSON.parse(toolResults[0] ?? '{}').error as string;

        expect(error).toContain('criteria.genes.operator');
        expect(error).toContain('"and"|"or"');
        // run_query's own schema check reports the path (the union passes invalid criteria through to it).
        expect(events.some((e) => e.type === 'step' && e.step.status === 'error')).toBe(true);
    });

    it('points RD arguments at the RD fields, not at the MTB option of the union', async () => {
        const errors: string[] = [];

        for (const criteria of [
            { diagnoses: [{ system: 'ORPHA', code: '558' }] },
            { hpo: ['HP:0001166'], variants: [{ gene: 'HGNC:1', protein: 'x' }] },
        ]) {
            const { toolResults } = await turn({
                script: [callStep('run_query', { criteria }), { type: 'answer', text: 'ok' }],
                tools: [createRunQueryTool()],
                useCase: 'rd',
            });

            errors.push(JSON.parse(toolResults[0] ?? '{}').error as string);
        }

        expect(errors[0]).toContain('criteria.diagnoses.0.system');
        expect(errors[0]).toContain('"orpha"|"icd10gm"|"alphaid"');
        expect(errors[0]).not.toContain('expected string');
        expect(errors[1]).toContain('criteria.variants.0');
        expect(errors[1]).toContain('"protein"');
        expect(errors[1]).not.toContain('"hpo"');
    });

    it('lists the first issues with their paths', async () => {
        const tool: ITool = {
            ...countTool(),
            schema: z.object({
                code: z.string(), 
                limit: z.number(), 
                extra: z.boolean(), 
            }).strict(),
        };
        const { toolResults } = await turn({
            script: [callStep('count_patients', { code: 1, limit: 'x' }), { type: 'answer', text: 'ok' }],
            tools: [tool],
        });
        const error = JSON.parse(toolResults[0] ?? '{}').error as string;

        expect(error).toMatch(/code: .*expected string/);
        expect(error).toMatch(/limit: .*expected number/);
        expect(error).toMatch(/extra: .*expected boolean/);
    });

    it('tells the model when the arguments were not valid JSON', async () => {
        const { toolResults } = await turn({
            script: [callStep('count_patients', { __invalid: '{"code": C34' }), { type: 'answer', text: 'ok' }],
            tools: [countTool()],
        });
        const error = JSON.parse(toolResults[0] ?? '{}').error as string;

        expect(error).toContain('not valid JSON');
        expect(error).toContain('{"code": C34');
    });

    it('keeps the text of a DIP error away from the model and the step list, and logs it', async () => {
        const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const raw = 'Invalid Query ID 3f2a9c1e-0000-4000-8000-000000000000 <html>nginx/1.25 at dip-gw.internal</html>';
        const failing: ITool = {
            ...countTool(),
            run: async () => {
                throw new DipError(502, raw);
            },
        };
        const { toolResults, events } = await turn({
            script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
            tools: [failing],
        });
        const step = events.find((e) => e.type === 'step' && e.step.status === 'error');

        expect(toolResults[0]).not.toContain('3f2a9c1e');
        expect(toolResults[0]).not.toContain('nginx');
        expect(JSON.parse(toolResults[0] ?? '{}').error).toContain('HTTP 502');
        expect(step).toMatchObject({ step: { summary: 'Fehler der DIP-API (HTTP 502)' } });

        const logged = consoleSpy.mock.calls.flat().join(' ');

        expect(logged).toContain('DIP error 502: Invalid Query ID <id>');
        expect(logged).not.toContain('3f2a9c1e');

        consoleSpy.mockRestore();
    });

    it('logs DIP errors without patient path segments', async () => {
        const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const failing: ITool = {
            ...countTool(),
            run: async () => {
                throw new DipError(400, 'Bad request: mtb/queries/q/patient-record/PSN-4711 and patient-directory/PSN-4712');
            },
        };

        await turn({
            script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
            tools: [failing],
        });

        const logged = consoleSpy.mock.calls.flat().join(' ');

        expect(logged).toContain('patient-record/<redacted>');
        expect(logged).not.toContain('PSN-471');

        consoleSpy.mockRestore();
    });

    it('tells the model not to retry a request the DIP client refused to send', async () => {
        const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const failing: ITool = {
            ...countTool(),
            run: async () => {
                throw new DipError(0, 'Refusing non-relative DIP path: mtb/queries/<id>/patient-record/<redacted>');
            },
        };
        const { toolResults, events } = await turn({
            script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
            tools: [failing],
        });
        const step = events.find((e) => e.type === 'step' && e.step.status === 'error');

        expect(JSON.parse(toolResults[0] ?? '{}').error).toContain('Do not retry');
        expect(step).toMatchObject({ step: { summary: 'Ungültige Anfrage, nicht an die DIP-API gesendet' } });

        consoleSpy.mockRestore();
    });

    it('logs model and unexpected errors without UUIDs', async () => {
        const { ModelError } = await import('../../../../src/runtime/server/errors');
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const uuid = '3f2a9c1e-0000-4000-8000-000000000000';
        const throwing: ITool = {
            ...countTool(),
            run: async () => {
                throw new Error(`no row for ${uuid}`);
            },
        };

        await turn({
            script: [
                callStep('count_patients', { code: 'C34' }),
                () => {
                    throw new ModelError('auth', `session ${uuid} expired`);
                },
            ],
            tools: [throwing],
        });

        const logged = [...warnSpy.mock.calls, ...errorSpy.mock.calls].flat().map(String).join(' ');

        expect(logged).toContain('session <id> expired');
        expect(logged).toContain('no row for <id>');
        expect(logged).not.toContain('3f2a9c1e');

        warnSpy.mockRestore();
        errorSpy.mockRestore();
    });

    it('maps DIP errors per status class', async () => {
        const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const summaries: string[] = [];

        for (const status of [0, 403, 404, 400]) {
            const failing: ITool = {
                ...countTool(),
                run: async () => {
                    throw new DipError(status, 'raw backend text');
                },
            };
            const { events } = await turn({
                script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
                tools: [failing],
            });
            const step = events.find((e) => e.type === 'step' && e.step.status === 'error');

            summaries.push(step?.type === 'step' ? step.step.summary ?? '' : '');
        }

        expect(summaries).toEqual([
            'DIP-API nicht erreichbar',
            'Zugriff von der DIP-API verweigert (HTTP 403)',
            'Von der DIP-API nicht gefunden (HTTP 404)',
            'Anfrage von der DIP-API abgelehnt (HTTP 400)',
        ]);

        consoleSpy.mockRestore();
    });

    it('ends the turn with a server-built answer when cannot_answer runs', async () => {
        const {
            events, 
            requests, 
            result, 
        } = await turn({
            script: [
                callStep('cannot_answer', { reason: 'Die Daten enthalten keine Angaben zu einzelnen Patienten.' }),
                { type: 'answer', text: 'Ich empfehle Sotorasib.' },
            ],
            tools: [createCannotAnswerTool()],
        });
        const answer = events.find((e) => e.type === 'answer');

        expect(requests).toHaveLength(1);
        expect(answer).toMatchObject({
            type: 'answer',
            text: 'Diese Frage kann ich mit den aggregierten Kohortendaten dieses Standorts nicht beantworten. ' +
                'Grund: Die Daten enthalten keine Angaben zu einzelnen Patienten.',
        });
        expect(result.answer).not.toContain('Sotorasib');
        expect(events.map((e) => e.type)).toEqual(['step', 'step', 'answer', 'done']);
    });

    it('bounds the cannot_answer reason and skips the calls after it', async () => {
        const counted = vi.fn(async () => ({ count: 1 }));
        const { events } = await turn({
            script: [
                {
                    type: 'tool_calls',
                    calls: [
                        {
                            id: 'c1', 
                            name: 'cannot_answer', 
                            arguments: { reason: `Grund ${'x'.repeat(1000)}` }, 
                        },
                        {
                            id: 'c2', 
                            name: 'count_patients', 
                            arguments: { code: 'C34' }, 
                        },
                    ],
                },
            ],
            tools: [createCannotAnswerTool(), { ...countTool(), run: counted }],
        });
        const answer = events.find((e) => e.type === 'answer');

        expect(answer?.type === 'answer' ? answer.text.length : 0).toBeLessThan(450);
        expect(counted).not.toHaveBeenCalled();
    });

    it('does not let the cannot_answer reason verify its own numbers', async () => {
        const { events } = await turn({
            script: [callStep('cannot_answer', { reason: 'Es gibt nur 523 Patienten mit C34, das reicht nicht.' })],
            tools: [createCannotAnswerTool()],
        });

        expect(events.find((e) => e.type === 'answer')).toMatchObject({ unverifiedNumbers: ['523'] });
    });

    it('accepts numbers in the cannot_answer reason that earlier tool calls returned', async () => {
        const { events } = await turn({
            script: [
                callStep('count_patients', { code: 'C34' }),
                callStep('cannot_answer', { reason: 'Mit 523 Patienten ist die Gruppe zu klein.' }, 'c2'),
            ],
            tools: [countTool({ count: 523 }), createCannotAnswerTool()],
        });

        expect(events.find((e) => e.type === 'answer')).toMatchObject({ unverifiedNumbers: [] });
    });

    it('answers with the bare refusal when the cannot_answer reason is blank', async () => {
        const { events } = await turn({
            script: [callStep('cannot_answer', { reason: ' '.repeat(3) })],
            tools: [createCannotAnswerTool()],
        });

        expect(events.find((e) => e.type === 'answer')).toMatchObject({ text: 'Diese Frage kann ich mit den aggregierten Kohortendaten dieses Standorts nicht beantworten.' });
    });

    it('accepts count, total and share of queries from earlier turns as evidence', async () => {
        const conv = conversation({
            state: {
                queries: {
                    q1: {
                        handle: 'q1',
                        useCase: 'mtb',
                        criteria: { diagnoses: ['C34'] },
                        queryId: 'abc',
                        count: 1643,
                        total: 10329,
                        statement: 'Diagnose C34: 1.643 von 10.329 Patienten',
                        updatedAt: Date.now(),
                    },
                },
                nextHandle: 2,
            },
        });
        const { events } = await turn({
            script: [{ type: 'answer', text: 'Mit Lungenkarzinom (C34) sind es 1.643 von 10.329 Patienten, also 15,9 %.' }],
            tools: [countTool()],
            conv,
        });

        expect(events.find((e) => e.type === 'answer')).toMatchObject({ unverifiedNumbers: [] });
    });

    it('accepts facts of a patient record read in an earlier turn as evidence', async () => {
        const conv = conversation({
            mode: 'care',
            turns: 1,
            state: {
                queries: {},
                nextHandle: 1,
                patients: {
                    p1: {
                        handle: 'p1',
                        id: 'pseudonym-1',
                        shortId: '2DZWYQ',
                        foundInTurn: 1,
                        facts: {
                            demographics: { age: 42 },
                            ngs: [{
                                issuedOn: '2026-01-24', 
                                tmb: '4.89 mut/Mb low', 
                                snv: ['TERT c.-124C>T VAF 0.4121'], 
                            }],
                            carePlans: [{ issuedOn: '2026-01-31', medications: [{ drugs: 'Everolimus (L01EG02)' }] }],
                        },
                    },
                },
                nextPatient: 2,
            },
        });
        const { events } = await turn({
            script: [{
                type: 'answer',
                text: 'Patient 2DZWYQ (42 Jahre) erhielt laut Beschluss vom 31.01.2026 Everolimus; TMB 4,89 mut/Mb, TERT-VAF 41 %.',
            }],
            tools: [countTool()],
            conv,
        });

        expect(events.find((e) => e.type === 'answer')).toMatchObject({ unverifiedNumbers: [] });
    });

    it('still flags numbers that no earlier patient record has', async () => {
        const conv = conversation({
            mode: 'care',
            state: {
                queries: {},
                nextHandle: 1,
                patients: {
                    p1: {
                        handle: 'p1',
                        id: 'pseudonym-1',
                        shortId: '2DZWYQ',
                        facts: { carePlans: [{ issuedOn: '2026-01-31' }] },
                    },
                },
            },
        });
        const { events } = await turn({
            script: [{ type: 'answer', text: 'Patient 2DZWYQ ist 57 Jahre alt, Beschluss vom 30.01.2026.' }],
            tools: [countTool()],
            conv,
        });

        expect(events.find((e) => e.type === 'answer')).toMatchObject({ unverifiedNumbers: ['57', '30.01.2026'] });
    });

    it('numbers the turns in the conversation state', async () => {
        const conv = conversation();
        const seen: (number | undefined)[] = [];
        const tool: ITool = {
            ...countTool(),
            run: async (ctx) => {
                seen.push(ctx.state.turn);

                return { count: 1 };
            },
        };

        await turn({
            script: [callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }],
            tools: [tool],
            conv,
        });
        await turn({
            script: [callStep('count_patients', { code: 'C50' }), { type: 'answer', text: 'ok' }],
            tools: [tool],
            conv,
        });

        expect(seen).toEqual([1, 2]);
        expect(conv.state.turn).toBe(2);
        expect(conv.turns).toBe(2);
    });

    it('passes the access hook through to the tools', async () => {
        const access = vi.fn(async () => undefined);
        let received: IToolContext['access'];
        const tool: ITool = {
            ...countTool(),
            run: async (ctx) => {
                received = ctx.access;

                return { count: 1 };
            },
        };
        const { emit } = collectEvents();

        await runTurn({
            config: config(),
            provider: createFakeProvider([callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }]),
            tools: [tool],
            user,
            useCase: 'mtb',
            mode: 'care',
            conversation: conversation({ mode: 'care' }),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
            access,
        });

        expect(received).toBe(access);
    });

    it('tells the tools which words the user wrote in this conversation, not the model or a tool', async () => {
        let userWrote: IToolContext['userWrote'];
        const tool: ITool = {
            ...countTool(),
            run: async (ctx) => {
                userWrote = ctx.userWrote;

                return { count: 1, note: 'vgl. Fall PSN-4711-ab' };
            },
        };
        const conv = conversation({
            mode: 'care',
            messages: [
                { role: 'user', content: 'Fasse 2dzwyq zusammen.' },
                { role: 'assistant', content: 'Patient QWERTZ ist ähnlich.' },
            ],
        });

        await runTurn({
            config: config(),
            provider: createFakeProvider([callStep('count_patients', { code: 'C34' }), { type: 'answer', text: 'ok' }]),
            tools: [tool],
            user,
            useCase: 'mtb',
            mode: 'care',
            conversation: conv,
            message: 'Und PSN-TUE-0815-ab?',
            emit: collectEvents().emit,
            signal: new AbortController().signal,
            dip,
        });

        expect(userWrote?.('2DZWYQ')).toBe(true);
        expect(userWrote?.(' psn-tue-0815-ab ')).toBe(true);
        expect(userWrote?.('PSN-TUE')).toBe(true);
        expect(userWrote?.('PSN-TUE-08')).toBe(false);
        expect(userWrote?.('DZWY')).toBe(false);
        expect(userWrote?.('QWERTZ')).toBe(false);
        expect(userWrote?.('PSN-4711-ab')).toBe(false);
        expect(userWrote?.(' ')).toBe(false);
    });

    it('stops before the next tool call once the client has gone, and drops the turn', async () => {
        const controller = new AbortController();
        const ran: string[] = [];
        const tool: ITool = {
            ...countTool(),
            run: async (_ctx, args: { code: string }) => {
                ran.push(args.code);
                controller.abort();

                return { count: 1 };
            },
        };
        const conv = conversation();
        const { events, result } = await turn({
            script: [
                {
                    type: 'tool_calls',
                    calls: [
                        {
                            id: 'c1', 
                            name: 'count_patients', 
                            arguments: { code: 'C34' }, 
                        },
                        {
                            id: 'c2', 
                            name: 'count_patients', 
                            arguments: { code: 'C50' }, 
                        },
                    ],
                },
                { type: 'answer', text: 'Zu spät.' },
            ],
            tools: [tool],
            conv,
            signal: controller.signal,
        });

        expect(ran).toEqual(['C34']);
        expect(result.cancelled).toBe(true);
        expect(events.some((e) => e.type === 'error' || e.type === 'answer')).toBe(false);
        expect(events.at(-1)?.type).toBe('done');
        expect(conv.messages).toEqual([]);
        expect(conv.turns).toBe(0);
    });

    it('reports the turn deadline as model_timeout, not as a cancellation', async () => {
        const controller = new AbortController();
        const tool: ITool = {
            ...countTool(),
            run: async () => {
                controller.abort(new DOMException('deadline', 'TimeoutError'));

                return { count: 1 };
            },
        };
        const { events, result } = await turn({
            script: [callStep('count_patients', { code: 'C34' })],
            tools: [tool],
            signal: controller.signal,
        });

        expect(result.cancelled).toBe(false);
        expect(events.slice(-2)).toMatchObject([{ type: 'error', code: 'model_timeout' }, { type: 'done' }]);
    });

    it('emits an unexpected error before done and never after it', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { events, emit } = collectEvents();
        const result = await runTurn({
            config: config(),
            provider: {
                id: 'broken',
                next: async () => {
                    throw new TypeError('Cannot read properties of undefined');
                },
            },
            tools: [],
            user,
            useCase: 'mtb',
            conversation: conversation(),
            message: 'Frage',
            emit,
            signal: new AbortController().signal,
            dip,
        });

        expect(events.map((e) => e.type)).toEqual(['error', 'done']);
        expect(events[0]).toMatchObject({ code: 'internal' });
        expect(result.errorCode).toBe('internal');

        consoleSpy.mockRestore();
    });
});
