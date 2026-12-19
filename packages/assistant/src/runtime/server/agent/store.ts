import { randomUUID } from 'node:crypto';
import type { AssistantMode, UseCase } from '../../shared/types';
import type { IConversation } from './types';

const TTL_MS = 60 * 60 * 1000;
const MAX_CONVERSATIONS = 500;

/**
 * In-memory conversation store. Conversations are bound to a user id; another
 * user's id behaves like an unknown id. A conversation expires 60 minutes after
 * its last use; the store holds at most 500 conversations and evicts the least
 * recently used one first, never one whose turn is running.
 */
export class ConversationStore {
    /** In order of last use, least recent first. */
    private readonly conversations = new Map<string, IConversation>();

    /** Returns the conversation if it exists, belongs to `userId` and has not expired. */
    get(id: string, userId: string): IConversation | undefined {
        const conversation = this.conversations.get(id);

        if (!conversation || conversation.userId !== userId) {
            return undefined;
        }

        if (Date.now() - conversation.updatedAt > TTL_MS) {
            this.conversations.delete(id);

            return undefined;
        }

        this.markUsed(conversation);

        return conversation;
    }

    /** Creates a new conversation for `userId`, `useCase` and `mode`, evicting the least recently used one when at capacity. */
    create(userId: string, useCase: UseCase, mode: AssistantMode = 'research'): IConversation {
        this.evictExpired();

        if (this.conversations.size >= MAX_CONVERSATIONS) {
            for (const [id, candidate] of this.conversations) {
                if (!candidate.running) {
                    this.conversations.delete(id);

                    break;
                }
            }
        }

        const conversation: IConversation = {
            id: randomUUID(),
            userId,
            useCase,
            mode,
            messages: [],
            state: { queries: {}, nextHandle: 1 },
            turns: 0,
            updatedAt: Date.now(),
            running: false,
        };

        this.conversations.set(conversation.id, conversation);

        return conversation;
    }

    /** Marks the conversation as used (resets the expiry timer). */
    touch(id: string): void {
        const conversation = this.conversations.get(id);

        if (!conversation) {
            return;
        }

        conversation.updatedAt = Date.now();
        this.markUsed(conversation);
    }

    private markUsed(conversation: IConversation): void {
        this.conversations.delete(conversation.id);
        this.conversations.set(conversation.id, conversation);
    }

    private evictExpired(): void {
        const now = Date.now();

        for (const [id, conversation] of this.conversations) {
            if (!conversation.running && now - conversation.updatedAt > TTL_MS) {
                this.conversations.delete(id);
            }
        }
    }
}

/** Process-wide singleton; Nitro may instantiate handlers more than once. */
let shared: ConversationStore | undefined;

export function getConversationStore(): ConversationStore {
    shared ??= new ConversationStore();

    return shared;
}
