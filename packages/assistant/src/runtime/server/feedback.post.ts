import {
    createError,
    defineEventHandler,
    getRequestHeader,
    readBody,
    setResponseStatus,
} from 'h3';
import { useRuntimeConfig } from 'nitropack/runtime';
import { z } from 'zod';
import {
    getConversationStore,
    getRateLimiter,
    getTokenIntrospector,
    writeAuditEntry,
} from './agent';
import { checkAssistantConfig, resolveAssistantConfig } from './config';
import type { IFeedbackRequest } from '../shared/types';

const COMMENT_MAX_LENGTH = 2000;

const feedbackRequestSchema = z.object({
    conversationId: z.uuid(),
    turn: z.number().int().min(1),
    rating: z.enum(['up', 'down']),
    comment: z.string().max(COMMENT_MAX_LENGTH).optional(),
});

export default defineEventHandler(async (event) => {
    const config = resolveAssistantConfig(useRuntimeConfig(event));

    if (!config.enabled) {
        throw createError({ statusCode: 404, statusMessage: 'Not Found' });
    }

    const problems = checkAssistantConfig(config);

    if (problems.length > 0) {
        throw createError({ statusCode: 503, statusMessage: problems.join(' ') });
    }

    const header = getRequestHeader(event, 'authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() || undefined : undefined;

    if (!token) {
        throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
    }

    const user = await getTokenIntrospector().introspect(config, token);

    if (!user) {
        throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
    }

    // Own bucket, so that rating answers does not use up the user's chat requests.
    if (!getRateLimiter().check(`feedback:${user.id}`, config.rateLimitPerMinute)) {
        throw createError({ statusCode: 429, statusMessage: 'Too Many Requests' });
    }

    const body = await readBody(event);
    const parsed = feedbackRequestSchema.safeParse(body);

    if (!parsed.success) {
        throw createError({ statusCode: 400, statusMessage: 'Bad Request' });
    }

    const {
        conversationId, 
        turn, 
        rating, 
        comment, 
    } = parsed.data as IFeedbackRequest;
    const conversation = getConversationStore().get(conversationId, user.id);

    if (!conversation) {
        throw createError({ statusCode: 404, statusMessage: 'Not Found' });
    }

    if (turn > conversation.turns) {
        throw createError({ statusCode: 400, statusMessage: 'Bad Request' });
    }

    await writeAuditEntry(config.auditFile, {
        type: 'feedback',
        time: new Date().toISOString(),
        userId: user.id,
        conversationId,
        turn,
        rating,
        comment,
    });

    setResponseStatus(event, 204);

    return null;
});
