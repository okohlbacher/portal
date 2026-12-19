// @vitest-environment node
import { 
    chmod, 
    mkdtemp, 
    readFile, 
    readdir, 
    rm, 
    writeFile, 
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { 
    afterEach, 
    describe, 
    expect, 
    it, 
} from 'vitest';
import { ModelError } from '../../../../src/runtime/server/errors';
import { createCodexProvider } from '../../../../src/runtime/server/providers/codex';
import type { IAssistantConfig, IModelRequest } from '../../../../src/runtime/server/types';

function config(overrides: Partial<IAssistantConfig> = {}): IAssistantConfig {
    return {
        enabled: true,
        profile: 'demo',
        provider: 'codex-cli',
        model: 'gpt-6.3-astra',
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

const request: IModelRequest = {
    system: 'You are a data assistant.',
    messages: [{ role: 'user', content: 'How many patients with C34?' }],
    tools: [
        {
            name: 'lookup_code',
            description: 'Looks up a code in the catalogs.',
            parameters: {
                type: 'object', 
                properties: { code: { type: 'string' } }, 
                required: ['code'], 
                additionalProperties: false, 
            },
        },
    ],
};

const stubDirs: string[] = [];

/** Writes a Node stub script and returns its path. */
async function createStub(body: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'codex-stub-'));

    stubDirs.push(dir);

    const path = join(dir, 'stub.mjs');

    await writeFile(path, `#!/usr/bin/env node\n${body}`);
    await chmod(path, 0o755);

    return path;
}

afterEach(async () => {
    await Promise.all(stubDirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

/** Builds a stub that prints the given JSONL lines and exits 0. */
function printingStub(lines: string[]): string {
    return lines.map((l) => `console.log(${JSON.stringify(l)});`).join('\n');
}

function agentMessageEvent(text: string): string {
    return JSON.stringify({
        type: 'item.completed',
        item: {
            id: 'item_0', 
            type: 'agent_message', 
            text, 
            phase: 'final_answer', 
        },
    });
}

function turnCompletedEvent(inputTokens = 100, outputTokens = 20): string {
    return JSON.stringify({
        type: 'turn.completed',
        usage: { input_tokens: inputTokens, output_tokens: outputTokens },
    });
}

describe('createCodexProvider', () => {
    it('parses an answer from the JSONL output', async () => {
        const answer = JSON.stringify({
            kind: 'answer', 
            calls: [], 
            text: 'Das sind 42 Patienten.', 
        });
        const stub = await createStub(printingStub([
            JSON.stringify({ type: 'thread.started', thread_id: 'x' }),
            JSON.stringify({ type: 'turn.started' }),
            agentMessageEvent(answer),
            turnCompletedEvent(2570, 84),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));
        const decision = await provider.next(request);

        expect(decision.type).toBe('answer');

        if (!(decision.type === 'answer')) {
            return;
        }

        expect(decision.text).toBe('Das sind 42 Patienten.');
        expect(decision.usage).toEqual({ inputTokens: 2570, outputTokens: 84 });
    });

    it('parses tool calls with string arguments', async () => {
        const payload = JSON.stringify({
            kind: 'tool_calls',
            calls: [
                { name: 'lookup_code', arguments: '{"code":"C34"}' },
                { name: 'lookup_code', arguments: '{"code":"C34.1"}' },
            ],
            text: '',
        });
        const stub = await createStub(printingStub([
            JSON.stringify({ type: 'thread.started', thread_id: 'x' }),
            JSON.stringify({ type: 'turn.started' }),
            agentMessageEvent(payload),
            turnCompletedEvent(),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));
        const decision = await provider.next(request);

        expect(decision.type).toBe('tool_calls');

        if (!(decision.type === 'tool_calls')) {
            return;
        }

        expect(decision.calls).toHaveLength(2);
        expect(decision.calls[0]?.name).toBe('lookup_code');
        expect(decision.calls[0]?.arguments).toEqual({ code: 'C34' });
        expect(decision.calls[1]?.arguments).toEqual({ code: 'C34.1' });
    });

    it('maps non-JSON argument strings to { __invalid }', async () => {
        const payload = JSON.stringify({
            kind: 'tool_calls',
            calls: [{ name: 'lookup_code', arguments: 'not valid json' }],
            text: '',
        });
        const stub = await createStub(printingStub([
            agentMessageEvent(payload),
            turnCompletedEvent(),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));
        const decision = await provider.next(request);

        expect(decision.type).toBe('tool_calls');

        if (decision.type === 'tool_calls') {
            expect(decision.calls[0]?.arguments).toEqual({ __invalid: 'not valid json' });
        }
    });

    it('classifies a usage-limit turn.failed as rate_limit', async () => {
        const stub = await createStub(printingStub([
            JSON.stringify({ type: 'thread.started', thread_id: 'x' }),
            JSON.stringify({ type: 'turn.started' }),
            JSON.stringify({
                type: 'turn.failed',
                error: { message: "You've hit your usage limit for gpt-6.3-astra. Switch to another model now." },
            }),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'rate_limit' });
        await expect(provider.next(request)).rejects.toBeInstanceOf(ModelError);
    });

    it('classifies a network failure as network', async () => {
        const stub = await createStub(printingStub([
            JSON.stringify({ type: 'turn.failed', error: { message: 'Connection failed: error sending request' } }),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'network' });
    });

    it('classifies a not-logged-in stderr as auth', async () => {
        const stub = await createStub('console.error("Error: Not logged in. Run `codex login`."); process.exit(1);');
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'auth' });
    });

    it('times out when the process produces no output, leaving no process behind', async () => {
        const stub = await createStub('setInterval(() => {}, 1000);');
        const provider = createCodexProvider(config({ codexBin: stub, stepTimeoutMs: 500 }));
        const start = Date.now();

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'timeout' });
        expect(Date.now() - start).toBeLessThan(10_000);

        // Give the SIGKILL a moment, then verify no stub process survives.
        await new Promise((resolve) => {
            setTimeout(resolve, 500);
        });

        const { execSync } = await import('node:child_process');

        let leftover = '';

        try {
            leftover = execSync(`pgrep -fl ${stub} || true`).toString();
        } catch {
            // pgrep not available; skip the check
        }

        expect(leftover.trim()).toBe('');
    });

    it('passes the lock-down flags and --output-schema in the arguments', async () => {
        const recordDir = await mkdtemp(join(tmpdir(), 'codex-record-'));

        stubDirs.push(recordDir);

        const recordPath = join(recordDir, 'argv.json');
        const stub = await createStub([
            'import { writeFileSync } from \'node:fs\';',
            `writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(process.argv.slice(2)));`,
            `console.log(${JSON.stringify(agentMessageEvent(JSON.stringify({
                kind: 'answer', 
                calls: [], 
                text: 'ok', 
            })))});`,
            `console.log(${JSON.stringify(turnCompletedEvent())});`,
        ].join('\n'));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await provider.next(request);

        const argv = JSON.parse(await readFile(recordPath, 'utf8')) as string[];

        expect(argv).toContain('exec');
        expect(argv).toContain('read-only');
        expect(argv).toContain('--skip-git-repo-check');
        expect(argv).toContain('--ephemeral');
        expect(argv).toContain('--ignore-user-config');
        expect(argv).toContain('--ignore-rules');
        expect(argv).toContain('--no-subagents');
        expect(argv).toContain('shell_tool');
        expect(argv).toContain('unbounded_connection_retries');
        expect(argv).toContain('--output-schema');
        expect(argv).toContain('-m');
        expect(argv).toContain('gpt-6.3-astra');
        expect(argv.some((a) => a.startsWith('model_instructions_file='))).toBe(true);
        expect(argv.some((a) => a.startsWith('model_reasoning_effort='))).toBe(true);
        expect(argv.at(-1)).toBe('-');
    });

    it('passes only PATH, HOME and CODEX_HOME in the environment', async () => {
        const recordDir = await mkdtemp(join(tmpdir(), 'codex-record-'));

        stubDirs.push(recordDir);

        const recordPath = join(recordDir, 'env.json');
        const stub = await createStub([
            'import { writeFileSync } from \'node:fs\';',
            `writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(Object.keys(process.env).sort()));`,
            `console.log(${JSON.stringify(agentMessageEvent(JSON.stringify({
                kind: 'answer', 
                calls: [], 
                text: 'ok', 
            })))});`,
            `console.log(${JSON.stringify(turnCompletedEvent())});`,
        ].join('\n'));
        const provider = createCodexProvider(config({ codexBin: stub, codexHome: '/tmp/codex-home' }));

        await provider.next(request);

        const envKeys = (JSON.parse(await readFile(recordPath, 'utf8')) as string[])
            .filter((k) => k !== '__CF_USER_TEXT_ENCODING');

        expect(envKeys).toEqual(['CODEX_HOME', 'HOME', 'PATH']);
    });

    it('drops CODEX_HOME when the setting is empty', async () => {
        const recordDir = await mkdtemp(join(tmpdir(), 'codex-record-'));

        stubDirs.push(recordDir);

        const recordPath = join(recordDir, 'env.json');
        const stub = await createStub([
            'import { writeFileSync } from \'node:fs\';',
            `writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(Object.keys(process.env).sort()));`,
            `console.log(${JSON.stringify(agentMessageEvent(JSON.stringify({
                kind: 'answer', 
                calls: [], 
                text: 'ok', 
            })))});`,
            `console.log(${JSON.stringify(turnCompletedEvent())});`,
        ].join('\n'));
        const provider = createCodexProvider(config({ codexBin: stub, codexHome: '' }));

        await provider.next(request);

        const envKeys = (JSON.parse(await readFile(recordPath, 'utf8')) as string[])
            .filter((k) => k !== '__CF_USER_TEXT_ENCODING');

        expect(envKeys).toEqual(['HOME', 'PATH']);
    });

    it('removes the temporary directory after the call', async () => {
        const before = (await readdir(tmpdir())).filter((d) => d.startsWith('dip-assistant-codex-'));
        const stub = await createStub(printingStub([
            agentMessageEvent(JSON.stringify({
                kind: 'answer', 
                calls: [], 
                text: 'ok', 
            })),
            turnCompletedEvent(),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await provider.next(request);

        const after = (await readdir(tmpdir())).filter((d) => d.startsWith('dip-assistant-codex-'));

        expect(after).toEqual(before);
    });

    it('removes the temporary directory even after a timeout', async () => {
        const before = (await readdir(tmpdir())).filter((d) => d.startsWith('dip-assistant-codex-'));
        const stub = await createStub('setInterval(() => {}, 1000);');
        const provider = createCodexProvider(config({ codexBin: stub, stepTimeoutMs: 300 }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'timeout' });

        const after = (await readdir(tmpdir())).filter((d) => d.startsWith('dip-assistant-codex-'));

        expect(after).toEqual(before);
    });

    it('throws invalid_output when the agent message is not JSON', async () => {
        const stub = await createStub(printingStub([
            agentMessageEvent('this is not json'),
            turnCompletedEvent(),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'invalid_output' });
    });

    it('throws invalid_output when no agent_message is present', async () => {
        const stub = await createStub(printingStub([
            JSON.stringify({ type: 'thread.started', thread_id: 'x' }),
            turnCompletedEvent(),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'invalid_output' });
    });

    it('throws invalid_output when an answer has no text', async () => {
        const stub = await createStub(printingStub([
            agentMessageEvent(JSON.stringify({
                kind: 'answer', 
                calls: [], 
                text: ' ', 
            })),
            turnCompletedEvent(),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'invalid_output' });
    });

    it('does not count reasoning tokens as input', async () => {
        const stub = await createStub(printingStub([
            agentMessageEvent(JSON.stringify({
                kind: 'answer', 
                calls: [], 
                text: 'ok', 
            })),
            JSON.stringify({
                type: 'turn.completed',
                usage: {
                    input_tokens: 2655, 
                    output_tokens: 84, 
                    reasoning_output_tokens: 15, 
                },
            }),
        ]));
        const provider = createCodexProvider(config({ codexBin: stub }));
        const decision = await provider.next(request);

        expect(decision.usage).toEqual({ inputTokens: 2655, outputTokens: 84 });
    });

    it('reports the exit code when the CLI fails without any message', async () => {
        const stub = await createStub('process.exit(3);');
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ message: expect.stringContaining('exited with code 3') });
    });

    it('survives a CLI that exits before reading a large transcript', async () => {
        const stub = await createStub('process.exit(1);');
        const provider = createCodexProvider(config({ codexBin: stub }));
        const big: IModelRequest = { ...request, messages: [{ role: 'user', content: 'x'.repeat(4 * 1024 * 1024) }] };

        await expect(provider.next(big)).rejects.toBeInstanceOf(ModelError);
    });

    it('kills the CLI and fails when it writes more than 1 MB', async () => {
        const answer = agentMessageEvent(JSON.stringify({
            kind: 'answer', 
            calls: [], 
            text: 'ok', 
        }));
        const stub = await createStub([
            'const noise = JSON.stringify({ type: \'item.started\', item: { type: \'reasoning\', text: \'x\'.repeat(1000) } });',
            'for (let i = 0; i < 2000; i++) { process.stdout.write(noise + "\\n"); }',
            `process.stdout.write(${JSON.stringify(answer)} + "\\n");`,
            `process.stdout.write(${JSON.stringify(turnCompletedEvent())} + "\\n");`,
        ].join('\n'));
        const provider = createCodexProvider(config({ codexBin: stub }));

        await expect(provider.next(request)).rejects.toMatchObject({ kind: 'invalid_output' });
    });

    it('has id codex-cli:<model>', () => {
        const provider = createCodexProvider(config({ model: 'gpt-6-luna' }));

        expect(provider.id).toBe('codex-cli:gpt-6-luna');
    });
});
