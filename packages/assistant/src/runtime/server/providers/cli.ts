import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ModelError } from '../errors';
import type {
    IModelRequest,
    IModelUsage,
    IToolCall,
    ModelDecision,
    ModelMessage,
} from '../types';

/** Cap on stdout plus stderr; real runs write a few KB. */
export const MAX_OUTPUT_LENGTH = 1024 * 1024;

/**
 * Strict output schema shared by the CLI providers (docs/codex-adapter.md §3): every property
 * required, `additionalProperties: false` on every object, no `oneOf`/`anyOf`. Tool arguments
 * travel as a JSON-encoded string because a free-form object is rejected by strict mode.
 */
export const DECISION_SCHEMA = {
    type: 'object',
    properties: {
        kind: { type: 'string', enum: ['tool_calls', 'answer'] },
        calls: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    arguments: { type: 'string', description: 'JSON-encoded argument object for the tool' },
                },
                required: ['name', 'arguments'],
                additionalProperties: false,
            },
        },
        text: { type: 'string' },
    },
    required: ['kind', 'calls', 'text'],
    additionalProperties: false,
};

/** Renders the message transcript that goes to the CLI's stdin. */
export function renderTranscript(messages: ModelMessage[]): string {
    const lines: string[] = ['Conversation so far:'];

    for (const message of messages) {
        switch (message.role) {
            case 'user':
                lines.push(`USER: ${message.content}`);

                break;
            case 'assistant':
                lines.push(`ASSISTANT: ${message.content}`);

                break;
            case 'tool_calls':
                for (const call of message.calls) {
                    lines.push(`TOOL_CALL ${call.name} ${JSON.stringify(call.arguments)}`);
                }

                break;
            case 'tool_result':
                lines.push(`TOOL_RESULT ${message.name} ${message.content}`);

                break;
        }
    }

    lines.push('Decide the next step.');

    return lines.join('\n');
}

/** Builds the instructions: the system prompt plus the tool catalogue. */
export function buildInstructions(system: string, tools: IModelRequest['tools']): string {
    const catalogue = tools
        .map((tool) => {
            const schema = JSON.stringify(tool.parameters);

            return `- ${tool.name}: ${tool.description}\n  Arguments (JSON schema): ${schema}`;
        })
        .join('\n');

    return `${system}

You cannot run tools yourself. Instead you return ONE JSON object matching the response schema:
- kind="tool_calls": list the tool calls to run next in "calls" (each with "name" and "arguments" as a JSON-encoded string); set "text" to "".
- kind="answer": set "calls" to [] and write the answer for the user in "text".

Tools:
${catalogue}`;
}

/**
 * Runs a CLI once: writes `input` to stdin, collects stdout and stderr up to MAX_OUTPUT_LENGTH,
 * and kills it on timeout or abort. Throws ModelError for spawn failure, abort, timeout and overflow;
 * the caller interprets exit code and output.
 */
export async function runCli(options: {
    label: string;
    bin: string;
    args: string[];
    cwd: string;
    env: Record<string, string>;
    input: string;
    timeoutMs: number;
    signal?: AbortSignal;
}): Promise<{
    stdout: string; 
    stderr: string; 
    code: number | null; 
    exitSignal: NodeJS.Signals | null 
}> {
    const child = spawn(options.bin, options.args, {
        cwd: options.cwd,
        env: options.env,
        stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = false;
    let overflow = false;

    const stop = () => {
        child.kill('SIGTERM');
        setTimeout(() => {
            if (child.exitCode === null && child.signalCode === null) {
                child.kill('SIGKILL');
            }
        }, 3000).unref();
    };

    const collect = (append: (d: string) => void) => (d: string) => {
        if (overflow) {
            return;
        }

        if (stdout.length + stderr.length + d.length > MAX_OUTPUT_LENGTH) {
            overflow = true;
            stop();

            return;
        }

        append(d);
    };

    child.stdout.setEncoding('utf8').on('data', collect((d) => {
        stdout += d;
    }));
    child.stderr.setEncoding('utf8').on('data', collect((d) => {
        stderr += d;
    }));
    // The CLI may exit before it has read the transcript (EPIPE); its exit status reports the failure.
    child.stdin.on('error', () => undefined);

    const killTimer = setTimeout(() => {
        timedOut = true;
        stop();
    }, options.timeoutMs);

    const onAbort = () => {
        aborted = true;
        stop();
    };

    if (options.signal) {
        if (options.signal.aborted) {
            onAbort();
        } else {
            options.signal.addEventListener('abort', onAbort, { once: true });
        }
    }

    child.stdin.end(options.input);

    const {
        code,
        signal: exitSignal,
        spawnError,
    } = await new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
        spawnError?: Error;
    }>((resolve) => {
        child.on('error', (e) => resolve({
            code: null,
            signal: null,
            spawnError: e,
        }));
        child.on('close', (code, signal) => resolve({ code, signal }));
    });

    clearTimeout(killTimer);
    options.signal?.removeEventListener('abort', onAbort);

    if (spawnError) {
        throw new ModelError('config', `Failed to spawn ${options.bin}: ${spawnError.message}`);
    }

    if (aborted) {
        throw new ModelError('timeout', 'The request was aborted.');
    }

    if (timedOut) {
        throw new ModelError('timeout', `${options.label} did not finish within ${options.timeoutMs} ms.`);
    }

    if (overflow) {
        throw new ModelError('invalid_output', `${options.label} wrote more than ${MAX_OUTPUT_LENGTH} characters.`);
    }

    return {
        stdout,
        stderr,
        code,
        exitSignal,
    };
}

/** Turns a parsed decision object (DECISION_SCHEMA) into a ModelDecision. */
export function toDecision(
    value: {
        kind?: unknown; 
        calls?: { name: string; arguments: string }[]; 
        text?: unknown 
    },
    usage: IModelUsage | undefined,
): ModelDecision {
    if (value.kind === 'answer') {
        if (typeof value.text !== 'string' || value.text.trim().length === 0) {
            throw new ModelError('invalid_output', 'kind "answer" without text');
        }

        return {
            type: 'answer',
            text: value.text,
            usage,
        };
    }

    if (value.kind === 'tool_calls') {
        const calls: IToolCall[] = (value.calls ?? []).map((call, index) => {
            let args: unknown;

            try {
                args = JSON.parse(call.arguments);
            } catch {
                args = { __invalid: call.arguments };
            }

            return {
                // Unique across steps: the page updates its step list by this id.
                id: `call_${randomUUID().slice(0, 8)}_${index}`,
                name: call.name,
                arguments: args,
            };
        });

        return {
            type: 'tool_calls',
            calls,
            usage,
        };
    }

    throw new ModelError('invalid_output', `unknown kind: ${String(value.kind)}`);
}
