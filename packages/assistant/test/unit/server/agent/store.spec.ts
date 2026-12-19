// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ConversationStore } from '../../../../src/runtime/server/agent/store';

describe('ConversationStore', () => {
    it('creates a conversation with a uuid and initial state', () => {
        const store = new ConversationStore();
        const conv = store.create('user-1', 'mtb');

        expect(conv.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(conv.userId).toBe('user-1');
        expect(conv.messages).toEqual([]);
        expect(conv.state).toEqual({ queries: {}, nextHandle: 1 });
        expect(conv.turns).toBe(0);
        expect(conv.running).toBe(false);
    });

    it('returns the conversation for the owning user', () => {
        const store = new ConversationStore();
        const conv = store.create('user-1', 'mtb');

        expect(store.get(conv.id, 'user-1')).toBe(conv);
    });

    it('behaves like an unknown id for another user', () => {
        const store = new ConversationStore();
        const conv = store.create('user-1', 'mtb');

        expect(store.get(conv.id, 'user-2')).toBeUndefined();
    });

    it('returns undefined for an unknown id', () => {
        const store = new ConversationStore();

        expect(store.get('nonexistent', 'user-1')).toBeUndefined();
    });

    it('expires conversations after 60 minutes', () => {
        const store = new ConversationStore();
        const conv = store.create('user-1', 'mtb');

        // Simulate expiry by backdating updatedAt.
        conv.updatedAt = Date.now() - 61 * 60 * 1000;

        expect(store.get(conv.id, 'user-1')).toBeUndefined();
    });

    it('touch resets the expiry timer', () => {
        const store = new ConversationStore();
        const conv = store.create('user-1', 'mtb');

        conv.updatedAt = Date.now() - 59 * 60 * 1000;
        store.touch(conv.id);

        expect(store.get(conv.id, 'user-1')).toBe(conv);
    });

    it('evicts the oldest conversation when at capacity', () => {
        const store = new ConversationStore();
        const first = store.create('user-1', 'mtb');

        // Fill the store to capacity (500) plus one.
        for (let i = 0; i < 500; i++) {
            store.create(`user-${i}`, 'mtb');
        }

        expect(store.get(first.id, 'user-1')).toBeUndefined();
    });

    it('binds the conversation to its use case', () => {
        const store = new ConversationStore();

        expect(store.create('user-1', 'rd').useCase).toBe('rd');
    });

    it('evicts the least recently used conversation, not the first created', () => {
        const store = new ConversationStore();
        const first = store.create('user-1', 'mtb');
        const second = store.create('user-2', 'mtb');

        for (let i = 0; i < 498; i++) {
            store.create(`user-${i + 3}`, 'mtb');
        }

        // Using the first conversation makes the second the least recently used one.
        expect(store.get(first.id, 'user-1')).toBe(first);

        store.create('user-new', 'mtb');

        expect(store.get(first.id, 'user-1')).toBe(first);
        expect(store.get(second.id, 'user-2')).toBeUndefined();
    });

    it('never evicts a conversation whose turn is running', () => {
        const store = new ConversationStore();
        const running = store.create('user-1', 'mtb');

        running.running = true;

        for (let i = 0; i < 600; i++) {
            store.create(`user-${i + 2}`, 'mtb');
        }

        expect(store.get(running.id, 'user-1')).toBe(running);
    });
});
