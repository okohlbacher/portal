import { z } from 'zod';
import type { AssistantErrorCode } from '../../shared/types';
import { REFUSED_PATH_MESSAGE, redactDipText } from '../dip/client';
import { DipError, ModelError, ToolError } from '../errors';
import type {
    IConversationState,
    IModelUsage,
    ITool,
    IToolCall,
    IToolContext,
    IToolSpec,
    ModelDecision,
    ModelMessage,
} from '../types';
import { findUnverifiedNumbers } from './numbers';
import { buildSystemPrompt } from './prompt';
import type { IAuditToolCall, IRunTurnOptions, ITurnResult } from './types';

const MAX_TOOL_CALLS_PER_STEP = 4;
const MAX_TOOL_RESULT_BYTES = 8192;
const MAX_ARGUMENT_ISSUES = 3;

/** German user-facing messages for the error codes the loop can emit. */
const ERROR_MESSAGES = {
    model_timeout: 'Das Modell hat zu lange gebraucht. Bitte versuchen Sie es erneut.',
    model_unavailable: 'Das Modell ist derzeit nicht erreichbar. Bitte versuchen Sie es später erneut.',
    step_limit: 'Die maximale Anzahl von Schritten wurde erreicht. Bitte präzisieren Sie Ihre Frage.',
    internal: 'Ein interner Fehler ist aufgetreten. Bitte versuchen Sie es erneut.',
} as const;

type ErrorMessageKey = keyof typeof ERROR_MESSAGES;

function errorMessage(code: AssistantErrorCode): string {
    const key: ErrorMessageKey = code in ERROR_MESSAGES ? code as ErrorMessageKey : 'internal';

    return ERROR_MESSAGES[key];
}

/** Maps a ModelErrorKind to the SSE error code and its German message. */
function mapModelError(kind: string): { code: AssistantErrorCode; message: string } {
    switch (kind) {
        case 'timeout':
            return { code: 'model_timeout', message: ERROR_MESSAGES.model_timeout };
        case 'auth':
        case 'rate_limit':
        case 'network':
        case 'config':
            return { code: 'model_unavailable', message: ERROR_MESSAGES.model_unavailable };
        default:
            return { code: 'internal', message: ERROR_MESSAGES.internal };
    }
}

function toToolSpecs(tools: ITool[]): IToolSpec[] {
    return tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: z.toJSONSchema(tool.schema) as Record<string, unknown>,
    }));
}

/**
 * Safe texts for a failed DIP call, per status class: English for the model, German for the step list.
 * The gateway's own text can name query ids or internal hosts, so it only goes to the server log.
 */
function describeDipError(error: DipError): { model: string; summary: string } {
    const { status } = error;

    if (error.message.startsWith(REFUSED_PATH_MESSAGE)) {
        return {
            model: 'The request was not sent: its DIP path is invalid. Do not retry it.',
            summary: 'Ungültige Anfrage, nicht an die DIP-API gesendet',
        };
    }

    if (status === 0) {
        return {
            model: 'The DIP API did not respond (network error or timeout). Try again later.',
            summary: 'DIP-API nicht erreichbar',
        };
    }

    if (status === 401 || status === 403) {
        return {
            model: `The DIP API refused access (HTTP ${status}).`,
            summary: `Zugriff von der DIP-API verweigert (HTTP ${status})`,
        };
    }

    if (status === 404) {
        return {
            model: 'The DIP API did not find the requested resource (HTTP 404).',
            summary: 'Von der DIP-API nicht gefunden (HTTP 404)',
        };
    }

    if (status >= 500) {
        return {
            model: `The DIP API failed (HTTP ${status}). Try again later.`,
            summary: `Fehler der DIP-API (HTTP ${status})`,
        };
    }

    return {
        model: `The DIP API rejected the request (HTTP ${status}).`,
        summary: `Anfrage von der DIP-API abgelehnt (HTTP ${status})`,
    };
}

interface IArgumentIssue {
    path: PropertyKey[];
    message: string;
}

function shallowestIssueDepth(issues: readonly z.core.$ZodIssue[]): number {
    return Math.min(...issues.map((issue) => issue.path.length));
}

/**
 * The union option the arguments most likely meant. An option that fails right at the union
 * (unknown keys, wrong type) is the wrong one, so the option whose shallowest issue is deepest wins;
 * ties go to the option with fewer issues.
 */
function closestOption(options: readonly (readonly z.core.$ZodIssue[])[]): readonly z.core.$ZodIssue[] {
    return options.reduce((best, option) => {
        const depth = shallowestIssueDepth(option);
        const bestDepth = shallowestIssueDepth(best);

        if (depth !== bestDepth) {
            return depth > bestDepth ? option : best;
        }

        return option.length < best.length ? option : best;
    });
}

/** Flattens zod issues. A failed union is replaced by the issues of its closest option. */
function flattenIssues(issues: readonly z.core.$ZodIssue[], prefix: PropertyKey[] = []): IArgumentIssue[] {
    const flat: IArgumentIssue[] = [];

    for (const issue of issues) {
        const path = [...prefix, ...issue.path];

        if (issue.code === 'invalid_union' && issue.errors.length > 0) {
            flat.push(...flattenIssues(closestOption(issue.errors), path));
        } else {
            flat.push({ path, message: issue.message });
        }
    }

    return flat;
}

function describeArgumentIssues(error: z.ZodError): string {
    const issues = flattenIssues(error.issues)
        .slice(0, MAX_ARGUMENT_ISSUES)
        .map(({ path, message }) => `${path.length > 0 ? path.map(String).join('.') : '(arguments)'}: ${message}`);

    return `Invalid arguments. ${issues.join('; ')}`;
}

/** The providers pass arguments that are not valid JSON on as `{ __invalid: <raw text> }`. */
function invalidJsonArguments(args: unknown): string | undefined {
    if (args === null || typeof args !== 'object' || Array.isArray(args)) {
        return undefined;
    }

    const keys = Object.keys(args);

    if (keys.length !== 1 || keys[0] !== '__invalid') {
        return undefined;
    }

    const raw = (args as { __invalid: unknown }).__invalid;

    return typeof raw === 'string' ? raw : JSON.stringify(raw);
}

function byteLength(text: string): number {
    return Buffer.byteLength(text, 'utf8');
}

interface ICut {
    parent: Record<string, unknown> | unknown[];
    key: string | number;
    size: number;
}

/** Finds the largest non-empty array or string below `parent[key]`. */
function findLargestCut(parent: Record<string, unknown> | unknown[], key: string | number, best?: ICut): ICut | undefined {
    const value = (parent as Record<string | number, unknown>)[key];
    let largest = best;

    if ((typeof value === 'string' || Array.isArray(value)) && value.length > 0) {
        const size = JSON.stringify(value).length;

        if (!largest || size > largest.size) {
            largest = {
                parent, 
                key, 
                size, 
            };
        }
    }

    if (Array.isArray(value)) {
        value.forEach((_, index) => {
            largest = findLargestCut(value, index, largest);
        });
    } else if (value !== null && typeof value === 'object') {
        for (const child of Object.keys(value)) {
            largest = findLargestCut(value as Record<string, unknown>, child, largest);
        }
    }

    return largest;
}

/**
 * Serialises a tool result for the model in at most MAX_TOOL_RESULT_BYTES of valid JSON.
 * A longer result keeps its shape: its largest array or string is halved until it fits,
 * and `truncated: true` is added.
 */
function serializeToolResult(result: unknown): string {
    const json = JSON.stringify(result ?? null);

    if (byteLength(json) <= MAX_TOOL_RESULT_BYTES) {
        return json;
    }

    const value: unknown = JSON.parse(json);
    const trimmed: Record<string, unknown> = value !== null && typeof value === 'object' && !Array.isArray(value) ?
        { ...value as Record<string, unknown>, truncated: true } :
        { result: value, truncated: true };
    let text = JSON.stringify(trimmed);

    while (byteLength(text) > MAX_TOOL_RESULT_BYTES) {
        let cut: ICut | undefined;

        for (const key of Object.keys(trimmed)) {
            cut = findLargestCut(trimmed, key, cut);
        }

        if (!cut) {
            return JSON.stringify({ truncated: true, error: 'The tool result was too large to return.' });
        }

        const current = (cut.parent as Record<string | number, string | unknown[]>)[cut.key] as string | unknown[];

        (cut.parent as Record<string | number, unknown>)[cut.key] = current.slice(0, Math.floor(current.length / 2));
        text = JSON.stringify(trimmed);
    }

    return text;
}

/**
 * Number-check evidence from earlier turns: count, total and share of the queries the system prompt
 * lists, and short code and last record summary of the patients found in this conversation.
 */
function earlierEvidence(state: IConversationState): unknown[] {
    const queries = Object.values(state.queries).map((record) => ({
        count: record.count,
        total: record.total,
        percent: record.total ? record.count / record.total * 100 : undefined,
    }));
    const patients = Object.values(state.patients ?? {}).map((ref) => ({
        shortId: ref.shortId,
        facts: ref.facts,
    }));

    return [...queries, ...patients];
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** True when `text` contains `word` (trimmed, ignoring case) with no letter or digit right before or after it. */
function containsWord(text: string, word: string): boolean {
    const haystack = text.toLowerCase();
    const needle = word.trim().toLowerCase();

    if (!needle) {
        return false;
    }

    for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) {
        if (!WORD_CHAR.test(haystack[i - 1] ?? '') && !WORD_CHAR.test(haystack[i + needle.length] ?? '')) {
            return true;
        }
    }

    return false;
}

/** Error text for the server log, without UUIDs or patient path segments. */
function logText(error: unknown): string {
    return redactDipText(Error.isError(error) ? error.stack ?? `${error.name}: ${error.message}` : String(error));
}

interface ICallOutcome {
    ok: boolean;
    /** Sent to the model as the tool result. */
    result: unknown;
    /** Validated arguments of a successful call. */
    args?: unknown;
    /** German one-liner for the step list. */
    summary?: string;
    /** Set when the tool ends the turn with this answer. */
    answer?: string;
}

async function executeCall(tool: ITool | undefined, call: IToolCall, ctx: IToolContext): Promise<ICallOutcome> {
    if (!tool) {
        const error = `Unknown tool: ${call.name}`;

        return {
            ok: false, 
            result: { error }, 
            summary: error, 
        };
    }

    const raw = invalidJsonArguments(call.arguments);

    if (raw !== undefined) {
        return {
            ok: false,
            result: { error: `The arguments are not valid JSON: ${raw.slice(0, 200)}. Send one JSON object that matches the tool's parameters.` },
            summary: 'Argumente sind kein gültiges JSON',
        };
    }

    const parsed = tool.schema.safeParse(call.arguments);

    if (!parsed.success) {
        return {
            ok: false,
            result: { error: describeArgumentIssues(parsed.error) },
            summary: 'Ungültige Argumente',
        };
    }

    try {
        const result = await tool.run(ctx, parsed.data);

        return {
            ok: true,
            result,
            args: parsed.data,
            summary: tool.summarize?.(result),
            answer: tool.answer?.(parsed.data),
        };
    } catch (e) {
        if (e instanceof ToolError) {
            return {
                ok: false, 
                result: { error: e.message }, 
                summary: e.message, 
            };
        }

        if (e instanceof DipError) {
            console.warn(`[assistant] tool ${call.name}: DIP error ${e.status}: ${redactDipText(e.message)}`);

            const safe = describeDipError(e);

            return {
                ok: false, 
                result: { error: safe.model }, 
                summary: safe.summary, 
            };
        }

        console.error(`[assistant] tool ${call.name} failed:`, logText(e));

        return {
            ok: false, 
            result: { error: 'internal error' }, 
            summary: 'internal error', 
        };
    }
}

/** The route aborts with a `TimeoutError` at the turn deadline; any other abort means the client went away. */
function isDeadline(signal: AbortSignal): boolean {
    return signal.aborted && (signal.reason as { name?: unknown } | undefined)?.name === 'TimeoutError';
}

/**
 * Runs one agent turn: calls the model up to `config.maxSteps` times, executes
 * the requested tool calls (at most 4 per step), and emits SSE events for every
 * step, the final answer and `done`. Always ends with `done`, also after errors,
 * and never emits anything after it. A turn the client cancelled is not added to the conversation.
 */
export async function runTurn(options: IRunTurnOptions): Promise<ITurnResult> {
    const {
        config,
        provider,
        tools,
        user,
        useCase,
        mode,
        conversation,
        message,
        emit,
        signal,
        dip,
        access,
    } = options;
    const startTime = Date.now();

    // Same number as the `turn` of the answer event and of the audit line of an answered turn;
    // a turn that ends without an answer is not counted, so the next one gets its number again.
    conversation.state.turn = conversation.turns + 1;

    const system = buildSystemPrompt(useCase, conversation.state, mode ?? conversation.mode);
    const toolSpecs = toToolSpecs(tools);
    const userMessages = [
        ...conversation.messages.flatMap((m) => (m.role === 'user' ? [m.content] : [])),
        message,
    ];
    const toolContext: IToolContext = {
        useCase,
        user,
        dip,
        state: conversation.state,
        emit,
        signal,
        access,
        userWrote: (text) => userMessages.some((content) => containsWord(content, text)),
    };

    const messages: ModelMessage[] = [
        ...conversation.messages,
        { role: 'user', content: message },
    ];

    const usage: IModelUsage = { inputTokens: 0, outputTokens: 0 };
    const toolCallsLog: IAuditToolCall[] = [];
    /** Results and validated arguments of the tool calls that ran in this turn. */
    const evidence: unknown[] = [];
    let steps = 0;
    let answer: string | undefined;
    let unverifiedNumbers: string[] = [];
    let errorCode: AssistantErrorCode | undefined;
    let invalidOutputRetries = 0;

    const emitError = (code: AssistantErrorCode) => {
        errorCode = code;
        emit({
            type: 'error',
            code,
            message: errorMessage(code),
        });
    };

    const emitAnswer = (text: string) => {
        answer = text;
        unverifiedNumbers = findUnverifiedNumbers(text, [...evidence, ...earlierEvidence(conversation.state)]);
        emit({
            type: 'answer',
            text,
            unverifiedNumbers,
            turn: conversation.turns + 1,
        });
    };

    try {
        while (answer === undefined && steps < config.maxSteps && !signal.aborted) {
            let decision: ModelDecision;

            try {
                decision = await provider.next({
                    system,
                    messages,
                    tools: toolSpecs,
                    signal,
                });
            } catch (e) {
                if (signal.aborted) {
                    break;
                }

                if (e instanceof ModelError) {
                    if (e.kind === 'invalid_output' && invalidOutputRetries === 0) {
                        invalidOutputRetries++;
                        messages.push({
                            role: 'user',
                            content: 'Your last response could not be parsed. ' +
                                'Respond with a single JSON object matching the required schema.',
                        });

                        continue;
                    }

                    const mapped = mapModelError(e.kind);

                    // Server log only, never SSE or audit: the operator's one clue (expired login, limit, wrong model).
                    console.warn(`[assistant] model error (${e.kind}) from ${provider.id}: ${redactDipText(e.message).slice(0, 500)}`);
                    emitError(mapped.code);

                    break;
                }

                throw e;
            }

            if (signal.aborted) {
                break;
            }

            steps++;

            if (decision.usage) {
                usage.inputTokens += decision.usage.inputTokens;
                usage.outputTokens += decision.usage.outputTokens;
            }

            if (decision.type === 'answer') {
                emitAnswer(decision.text);

                break;
            }

            const calls = decision.calls.slice(0, MAX_TOOL_CALLS_PER_STEP);

            messages.push({ role: 'tool_calls', calls });

            for (const call of calls) {
                if (signal.aborted) {
                    break;
                }

                const tool = tools.find((t) => t.name === call.name);
                const label = tool?.label ?? call.name;
                const stepId = call.id;

                emit({
                    type: 'step',
                    step: {
                        id: stepId,
                        tool: call.name,
                        label,
                        status: 'running',
                    },
                });

                const callStart = Date.now();
                const outcome = await executeCall(tool, call, toolContext);

                if (outcome.ok) {
                    evidence.push(outcome.result);

                    // The answer of a tool that ends the turn is built from its own arguments; they cannot verify it.
                    if (outcome.answer === undefined) {
                        evidence.push(outcome.args);
                    }
                }

                toolCallsLog.push({
                    name: call.name,
                    arguments: call.arguments,
                    ok: outcome.ok,
                    ms: Date.now() - callStart,
                });

                emit({
                    type: 'step',
                    step: {
                        id: stepId,
                        tool: call.name,
                        label,
                        status: outcome.ok ? 'ok' : 'error',
                        summary: outcome.summary,
                    },
                });

                messages.push({
                    role: 'tool_result',
                    callId: call.id,
                    name: call.name,
                    content: serializeToolResult(outcome.result),
                });

                if (outcome.answer !== undefined) {
                    emitAnswer(outcome.answer);

                    break;
                }
            }
        }

        if (answer === undefined && !errorCode) {
            if (isDeadline(signal)) {
                emitError('model_timeout');
            } else if (!signal.aborted && steps >= config.maxSteps) {
                emitError('step_limit');
            }
        }
    } catch (e) {
        console.error('[assistant] turn failed', logText(e));

        if (!errorCode) {
            emitError('internal');
        }
    } finally {
        const durationMs = Date.now() - startTime;

        emit({
            type: 'done',
            model: provider.id,
            steps,
            durationMs,
            usage: usage.inputTokens > 0 || usage.outputTokens > 0 ? usage : undefined,
        });

        if (answer !== undefined && !signal.aborted) {
            conversation.messages.push(
                { role: 'user', content: message },
                { role: 'assistant', content: answer },
            );
            conversation.turns++;
        }

        conversation.updatedAt = Date.now();
    }

    return {
        steps,
        durationMs: Date.now() - startTime,
        usage,
        unverifiedNumbers,
        errorCode,
        cancelled: signal.aborted && !isDeadline(signal),
        toolCalls: toolCallsLog,
        answer,
    };
}
