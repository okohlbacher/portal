import {
    createError,
    createEventStream,
    defineEventHandler,
    getRequestHeader,
    readBody,
} from 'h3';
import { useRuntimeConfig } from 'nitropack/runtime';
import { z } from 'zod';
import {
    getConversationStore,
    getRateLimiter,
    getTokenIntrospector,
    isAuditWritable,
    runTurn,
    writeAuditEntry,
    writeAuditEntryStrict,
} from './agent';
import { checkAssistantConfig, checkCareModeConfig, resolveAssistantConfig } from './config';
import { createDipClient } from './dip';
import { createProvider } from './providers';
import { createTools } from './tools';
import type { IAssistantConfig, IAssistantUser, IToolContext } from './types';
import { MESSAGE_MAX_LENGTH, PermissionName } from '../shared/constants';
import type {
    AssistantEvent,
    AssistantMode,
    IChatRequest,
    UseCase,
} from '../shared/types';

/** The assistant submits queries and reads their aggregate results, so it needs both permissions. */
const REQUIRED_PERMISSIONS: Record<UseCase, PermissionName[]> = {
    mtb: [PermissionName.MTB_QUERY_SUBMIT, PermissionName.MTB_RESULT_SUMMARY_READ],
    rd: [PermissionName.RD_QUERY_SUBMIT, PermissionName.RD_RESULT_SUMMARY_READ],
};

/** Care mode reads single records; the directory route needs both permissions, as in the portal. */
const CARE_PERMISSIONS: Record<UseCase, PermissionName[]> = {
    mtb: [PermissionName.MTB_PATIENT_RECORD_READ, PermissionName.MTB_PATIENT_DIRECTORY_READ],
    rd: [PermissionName.RD_PATIENT_RECORD_READ, PermissionName.RD_PATIENT_DIRECTORY_READ],
};

const SIMILARITY_PERMISSION: Record<UseCase, PermissionName> = {
    mtb: PermissionName.MTB_SIMILARITY_SEARCH,
    rd: PermissionName.RD_SIMILARITY_SEARCH,
};

const chatRequestSchema = z.object({
    conversationId: z.uuid().optional(),
    useCase: z.enum(['mtb', 'rd']),
    mode: z.enum(['research', 'care']).default('research'),
    message: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
});

function bearerToken(event: Parameters<typeof getRequestHeader>[0]): string | undefined {
    const header = getRequestHeader(event, 'authorization');

    return header?.startsWith('Bearer ') ? header.slice(7).trim() || undefined : undefined;
}

async function authenticate(config: IAssistantConfig, token: string): Promise<IAssistantUser> {
    const user = await getTokenIntrospector().introspect(config, token);

    if (!user) {
        throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
    }

    return user;
}

export default defineEventHandler(async (event) => {
    // 1. Configuration
    const config = resolveAssistantConfig(useRuntimeConfig(event));

    if (!config.enabled) {
        throw createError({ statusCode: 404, statusMessage: 'Not Found' });
    }

    const problems = checkAssistantConfig(config);

    if (problems.length > 0) {
        throw createError({ statusCode: 503, statusMessage: problems.join(' ') });
    }

    // 2. Token from the Authorization header only (never a cookie: no cross-site requests)
    const token = bearerToken(event);

    if (!token) {
        throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
    }

    // 3. Introspect the token
    const user = await authenticate(config, token);

    // 4. Validate the body
    const body = await readBody(event);
    const parsed = chatRequestSchema.safeParse(body);

    if (!parsed.success) {
        throw createError({ statusCode: 400, statusMessage: 'Bad Request' });
    }

    const {
        useCase,
        mode,
        message,
        conversationId,
    } = parsed.data as IChatRequest & { useCase: UseCase; mode: AssistantMode };

    // 5. Permissions, rate limit, busy check
    if (mode === 'care' && !config.careMode) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Forbidden',
            message: 'Der Versorgungsmodus ist an diesem Standort nicht freigeschaltet. Wechseln Sie zu Forschung.',
        });
    }

    // Research stays open when only the care-mode configuration is refused.
    const careProblems = config.careMode ? checkCareModeConfig(config) : [];

    if (mode === 'care' && careProblems.length > 0) {
        throw createError({
            statusCode: 503,
            statusMessage: 'Service Unavailable',
            message: careProblems.join(' '),
        });
    }

    const required = mode === 'care' ? [...REQUIRED_PERMISSIONS[useCase], ...CARE_PERMISSIONS[useCase]] : REQUIRED_PERMISSIONS[useCase];
    const missing = required.filter((permission) => !user.permissions.includes(permission));

    if (missing.length > 0) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Forbidden',
            message: `Ihnen fehlt die Berechtigung für den Assistenten im Bereich ${useCase.toUpperCase()} (${missing.join(', ')}).`,
        });
    }

    // Care mode logs every record access before the read; without a writable log it stays closed.
    if (mode === 'care' && !(await isAuditWritable(config.auditFile))) {
        throw createError({
            statusCode: 503,
            statusMessage: 'Service Unavailable',
            message: 'Das Zugriffsprotokoll ist nicht beschreibbar; der Versorgungsmodus ist gesperrt.',
        });
    }

    if (!getRateLimiter().check(user.id, config.rateLimitPerMinute)) {
        throw createError({ statusCode: 429, statusMessage: 'Too Many Requests' });
    }

    const store = getConversationStore();
    const existing = conversationId ? store.get(conversationId, user.id) : undefined;
    // A conversation belongs to one use case and one mode; a request for another starts a new one.
    let conversation = existing?.useCase === useCase && existing.mode === mode ? existing : undefined;
    const isNew = !conversation;

    if (!conversation) {
        conversation = store.create(user.id, useCase, mode);
    }

    if (conversation.running) {
        throw createError({ statusCode: 409, statusMessage: 'Conflict' });
    }

    conversation.running = true;
    store.touch(conversation.id);

    // 6. Event stream
    const stream = createEventStream(event);
    const abortController = new AbortController();
    const response = event.node.res;

    // h3's own close detection listens on the request, which has already closed once the body is read.
    response.once('close', () => {
        if (!response.writableFinished) {
            abortController.abort();
        }
    });

    const hardDeadline = setTimeout(
        () => abortController.abort(new DOMException('The turn deadline has passed.', 'TimeoutError')),
        config.maxSteps * config.stepTimeoutMs,
    );

    let doneSent = false;

    const emit = (e: AssistantEvent) => {
        doneSent ||= e.type === 'done';
        stream.push({ event: e.type, data: JSON.stringify(e) });
    };

    if (isNew) {
        emit({ type: 'conversation', conversationId: conversation.id });
    }

    // 7-9. Run the turn in the background: the response must start streaming before the turn ends.
    const dip = createDipClient({
        baseURL: config.apiUrl,
        token,
        timeoutMs: config.dipTimeoutMs,
    });
    const provider = createProvider(config);
    const active = conversation;

    // Care tools call this before every read of patient data; a line that cannot be written stops the read.
    const access: IToolContext['access'] = mode === 'care' ?
        async (record) => {
            try {
                await writeAuditEntryStrict(config.auditFile, {
                    type: 'access',
                    time: new Date().toISOString(),
                    userId: user.id,
                    conversationId: active.id,
                    turn: active.state.turn,
                    useCase,
                    mode,
                    tool: record.tool,
                    lookup: record.lookup,
                    patients: Object.fromEntries(record.patients.map((ref) => [ref.handle, ref.id])),
                });
            } catch (e) {
                console.error('[assistant] failed to write the access line', e);

                throw e;
            }
        } :
        undefined;

    const work = async () => {
        try {
            const result = await runTurn({
                config,
                provider,
                tools: createTools({
                    care: mode === 'care',
                    similarity: user.permissions.includes(SIMILARITY_PERMISSION[useCase]),
                    careAvailable: config.careMode && careProblems.length === 0,
                }),
                user,
                useCase,
                mode,
                conversation: active,
                message,
                emit,
                signal: abortController.signal,
                dip,
                access,
            });

            const queries: Record<string, string> = {};

            for (const [handle, record] of Object.entries(active.state.queries)) {
                queries[handle] = record.queryId;
            }

            const patients: Record<string, string> = {};

            for (const ref of Object.values(active.state.patients ?? {})) {
                patients[ref.handle] = ref.id;
            }

            await writeAuditEntry(config.auditFile, {
                type: 'turn',
                time: new Date().toISOString(),
                userId: user.id,
                conversationId: active.id,
                // Same number as the turn's access lines, also for a turn that failed or was cancelled.
                turn: active.state.turn,
                useCase,
                mode,
                question: message,
                toolCalls: result.toolCalls,
                queries,
                patients: mode === 'care' ? patients : undefined,
                provider: provider.id,
                steps: result.steps,
                durationMs: result.durationMs,
                usage: result.usage.inputTokens > 0 ? result.usage : undefined,
                unverifiedNumbers: result.unverifiedNumbers,
                errorCode: result.errorCode,
                cancelled: result.cancelled || undefined,
            });
        } catch (e) {
            console.error('[assistant] turn failed', e);

            // The event order ends with `done`; nothing may follow it.
            if (!doneSent) {
                emit({
                    type: 'error', 
                    code: 'internal', 
                    message: 'Interner Fehler des Assistenten.', 
                });
            }
        } finally {
            clearTimeout(hardDeadline);
            active.running = false;
            await stream.close();
        }
    };

    // ponytail: fire-and-forget; errors are caught inside, the stream is always closed
    work().catch(() => undefined);

    return stream.send();
});
