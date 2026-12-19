import { randomUUID } from 'node:crypto';
import { checkAssistantConfig } from '../config';
import { ModelError } from '../errors';
import type {
    IAssistantConfig,
    IModelProvider,
    IModelRequest,
    IModelUsage,
    IToolCall,
    ModelDecision,
    ModelMessage,
} from '../types';

interface IOpenAIMessage {
    role: string;
    content?: string | null;
    tool_calls?: {
        id: string; 
        type: string; 
        function: { name: string; arguments: string } 
    }[];
    tool_call_id?: string;
    name?: string;
}

/** Maps the internal ModelMessage list to OpenAI chat/completions messages. */
function mapMessages(messages: ModelMessage[]): IOpenAIMessage[] {
    const result: IOpenAIMessage[] = [];

    for (const message of messages) {
        switch (message.role) {
            case 'user':
                result.push({ role: 'user', content: message.content });

                break;
            case 'assistant':
                result.push({ role: 'assistant', content: message.content });

                break;
            case 'tool_calls':
                result.push({
                    role: 'assistant',
                    content: null,
                    tool_calls: message.calls.map((call) => ({
                        id: call.id,
                        type: 'function',
                        function: {
                            name: call.name,
                            arguments: typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments),
                        },
                    })),
                });

                break;
            case 'tool_result':
                result.push({
                    role: 'tool',
                    tool_call_id: message.callId,
                    name: message.name,
                    content: message.content,
                });

                break;
        }
    }

    return result;
}

export function createOpenAIProvider(config: IAssistantConfig, fetchImpl?: typeof fetch): IModelProvider {
    const doFetch = fetchImpl ?? fetch;

    return {
        id: `openai:${config.model}`,

        async next(request: IModelRequest): Promise<ModelDecision> {
            const problems = checkAssistantConfig(config);

            if (problems.length > 0) {
                throw new ModelError('config', problems.join(' '));
            }

            const url = `${config.endpoint}chat/completions`;
            const body = {
                model: config.model,
                messages: [
                    { role: 'system', content: request.system },
                    ...mapMessages(request.messages),
                ],
                tools: request.tools.map((tool) => ({
                    type: 'function',
                    function: {
                        name: tool.name,
                        description: tool.description,
                        parameters: tool.parameters,
                    },
                })),
                tool_choice: 'auto',
            };

            const timeout = AbortSignal.timeout(config.stepTimeoutMs);
            const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;

            let response: Response;

            try {
                response = await doFetch(url, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: `Bearer ${config.apiKey}`,
                    },
                    body: JSON.stringify(body),
                    // A redirect could carry the prompt to a host outside allowedHosts.
                    redirect: 'error',
                    signal,
                });
            } catch (e) {
                if (timeout.aborted) {
                    throw new ModelError('timeout', `Model request timed out after ${config.stepTimeoutMs} ms.`);
                }

                if (request.signal?.aborted) {
                    throw new ModelError('timeout', 'The request was aborted.');
                }

                throw new ModelError('network', String(e));
            }

            if (!response.ok) {
                const text = await response.text().catch(() => '');

                if (response.status === 401 || response.status === 403) {
                    throw new ModelError('auth', `HTTP ${response.status}: ${text.slice(0, 200)}`);
                }

                if (response.status === 429) {
                    throw new ModelError('rate_limit', `HTTP 429: ${text.slice(0, 200)}`);
                }

                if (response.status >= 500) {
                    throw new ModelError('network', `HTTP ${response.status}: ${text.slice(0, 200)}`);
                }

                throw new ModelError('unknown', `HTTP ${response.status}: ${text.slice(0, 200)}`);
            }

            let data: {
                choices?: {
                    message?: {
                        content?: string | null;
                        tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[];
                    };
                }[];
                usage?: { prompt_tokens?: number; completion_tokens?: number };
            };

            try {
                data = await response.json();
            } catch {
                if (timeout.aborted) {
                    throw new ModelError('timeout', `Model response body timed out after ${config.stepTimeoutMs} ms.`);
                }

                if (request.signal?.aborted) {
                    throw new ModelError('timeout', 'The request was aborted.');
                }

                throw new ModelError('invalid_output', 'Response body is not JSON.');
            }

            const usage: IModelUsage | undefined = data.usage ?
                {
                    inputTokens: data.usage.prompt_tokens ?? 0,
                    outputTokens: data.usage.completion_tokens ?? 0,
                } :
                undefined;

            const message = data.choices?.[0]?.message;

            if (!message) {
                throw new ModelError('invalid_output', 'No choices[0].message in the response.');
            }

            if (message.tool_calls && message.tool_calls.length > 0) {
                // Server-side ids: some servers repeat call_1, call_2 ... in every response.
                const prefix = randomUUID().slice(0, 8);
                const calls: IToolCall[] = message.tool_calls.map((tc, index) => {
                    const raw = tc.function?.arguments ?? '{}';
                    let args: unknown;

                    try {
                        args = JSON.parse(raw);
                    } catch {
                        args = { __invalid: raw };
                    }

                    return {
                        id: `call_${prefix}_${index}`,
                        name: tc.function?.name ?? '',
                        arguments: args,
                    };
                });

                return {
                    type: 'tool_calls', 
                    calls, 
                    usage, 
                };
            }

            if (typeof message.content === 'string' && message.content.trim().length > 0) {
                return {
                    type: 'answer', 
                    text: message.content, 
                    usage, 
                };
            }

            throw new ModelError('invalid_output', 'Neither tool_calls nor content in the response.');
        },
    };
}
