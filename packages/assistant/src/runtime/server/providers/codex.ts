import {
    mkdir,
    mkdtemp,
    rm,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModelError } from '../errors';
import type {
    IAssistantConfig,
    IModelProvider,
    IModelRequest,
    IModelUsage,
    ModelDecision,
} from '../types';
import {
    DECISION_SCHEMA,
    buildInstructions,
    renderTranscript,
    runCli,
    toDecision,
} from './cli';

/**
 * Lock-down arguments verified in docs/codex-adapter.md §1: no shell, no file reads,
 * no network tools, no subagents, no user config or rules, ephemeral session.
 */
const LOCK_ARGS = [
    '-s', 
    'read-only', 
    '--skip-git-repo-check', 
    '--ephemeral', 
    '--ignore-user-config', 
    '--ignore-rules',
    '--color', 
    'never', 
    '--json', 
    '-c', 
    'approval_policy=never',
    '--disable', 
    'shell_tool', 
    '--disable', 
    'sleep_tool', 
    '--disable', 
    'view_image',
    '--disable', 
    'apps', 
    '--disable', 
    'plugins', 
    '--disable', 
    'memories', 
    '--disable', 
    'image_generation',
    '--disable', 
    'browser_use', 
    '--disable', 
    'computer_use', 
    '--disable', 
    'goals',
    '--disable', 
    'unbounded_connection_retries', 
    '--no-subagents',
    '-c', 
    'web_search=disabled', 
    '-c', 
    'tools.experimental_request_user_input.enabled=false',
    '-c', 
    'include_permissions_instructions=false', 
    '-c', 
    'include_environment_context=false',
    '-c', 
    'skills.include_instructions=false',
];

interface ICodexEvent {
    type: string;
    item?: {
        id?: string;
        type?: string;
        text?: string;
        phase?: string;
        message?: string;
        severity?: string;
        tool?: string;
    };
    usage?: {
        input_tokens?: number;
        output_tokens?: number;
        reasoning_output_tokens?: number;
    };
    error?: { message?: string };
    message?: string;
}

/** Classifies a failure message into a ModelErrorKind (docs/codex-adapter.md §8). */
function classify(message: string): 'auth' | 'rate_limit' | 'network' | 'config' | 'unknown' {
    if (/Not logged in|access token could not be refreshed|unauthorized|\b401\b/i.test(message)) {
        return 'auth';
    }

    if (/usage limit|rate limit|quota|\b429\b/i.test(message)) {
        return 'rate_limit';
    }

    if (/Connection failed|stream disconnected|error sending request/i.test(message)) {
        return 'network';
    }

    if (/invalid_json_schema|Invalid schema|output schema file|not supported|unsupported_value/i.test(message)) {
        return 'config';
    }

    return 'unknown';
}

export function createCodexProvider(config: IAssistantConfig): IModelProvider {
    return {
        id: `codex-cli:${config.model}`,

        async next(request: IModelRequest): Promise<ModelDecision> {
            const dir = await mkdtemp(join(tmpdir(), 'dip-assistant-codex-'));
            const work = join(dir, 'work');
            const schemaPath = join(dir, 'schema.json');
            const instructionsPath = join(dir, 'instructions.md');

            try {
                await mkdir(work);
                await writeFile(schemaPath, JSON.stringify(DECISION_SCHEMA));
                await writeFile(instructionsPath, buildInstructions(request.system, request.tools));

                const args = [
                    'exec', 
                    ...LOCK_ARGS,
                    '-c', 
                    `model_instructions_file=${instructionsPath}`,
                    '-m', 
                    config.model,
                    '-c', 
                    `model_reasoning_effort=${config.effort}`,
                    '--output-schema', 
                    schemaPath,
                    '-',
                ];

                const env: Record<string, string> = {
                    PATH: process.env.PATH ?? '',
                    HOME: process.env.HOME ?? '',
                };

                if (config.codexHome) {
                    env.CODEX_HOME = config.codexHome;
                }

                const {
                    stdout,
                    stderr,
                    code,
                    exitSignal,
                } = await runCli({
                    label: 'Codex CLI',
                    bin: config.codexBin,
                    args,
                    cwd: work,
                    env,
                    input: renderTranscript(request.messages),
                    timeoutMs: config.stepTimeoutMs,
                    signal: request.signal,
                });

                const events = stdout
                    .split('\n')
                    .filter(Boolean)
                    .flatMap((line) => {
                        try {
                            return [JSON.parse(line) as ICodexEvent];
                        } catch {
                            return [];
                        }
                    });

                const failed = events.find((e) => e.type === 'turn.failed');
                const completed = events.find((e) => e.type === 'turn.completed');

                if (failed || code !== 0 || !completed) {
                    const message = failed?.error?.message ||
                        stderr.trim() ||
                        `Codex CLI exited with code ${code}${exitSignal ? `, signal ${exitSignal}` : ''}.`;

                    throw new ModelError(classify(message), message);
                }

                const messages_ = events.filter((e) => e.type === 'item.completed' && e.item?.type === 'agent_message');
                const final = messages_.find((e) => e.item?.phase === 'final_answer') ?? messages_.at(-1);

                if (!final?.item?.text) {
                    throw new ModelError('invalid_output', 'no agent_message in codex output');
                }

                const toolItems = events.filter((e) => 
                    (e.type === 'item.started' || e.type === 'item.completed') &&
                    e.item?.type !== 'agent_message' &&
                    e.item?.type !== 'error');

                if (toolItems.length > 0) {
                    console.warn(`[assistant] codex run showed ${toolItems.length} tool items despite lock-down flags`);
                }

                let value: Parameters<typeof toDecision>[0];

                try {
                    value = JSON.parse(final.item.text);
                } catch {
                    throw new ModelError('invalid_output', `agent_message text is not JSON: ${final.item.text.slice(0, 200)}`);
                }

                const usage: IModelUsage | undefined = completed.usage ?
                    {
                        // output_tokens already includes reasoning_output_tokens.
                        inputTokens: completed.usage.input_tokens ?? 0,
                        outputTokens: completed.usage.output_tokens ?? 0,
                    } :
                    undefined;

                return toDecision(value, usage);
            } finally {
                await rm(dir, { recursive: true, force: true });
            }
        },
    };
}
