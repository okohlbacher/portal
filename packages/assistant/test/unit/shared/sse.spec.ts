import { describe, expect, it } from 'vitest';
import { createEventParser } from '../../../src/runtime/shared';
import type { AssistantEvent } from '../../../src/runtime/shared';

describe('createEventParser', () => {
    it('emits one event per frame across chunk boundaries', () => {
        const events: AssistantEvent[] = [];
        const feed = createEventParser((e) => {
            events.push(e);
        });

        feed('event: conversation\ndata: {"type":"conversation","conversationId":"c1"}\n');
        expect(events).toHaveLength(0);
        feed('\nevent: done\r\ndata: {"type":"done","model":"fake","steps":1,"durationMs":5}\r\n\r\n');

        expect(events.map((e) => e.type)).toEqual(['conversation', 'done']);
    });

    it('skips frames without valid JSON data', () => {
        const events: AssistantEvent[] = [];
        const feed = createEventParser((e) => {
            events.push(e);
        });

        feed(': keep-alive\n\ndata: {broken\n\ndata: {"type":"error","code":"internal","message":"x"}\n\n');

        expect(events).toEqual([{
            type: 'error', 
            code: 'internal', 
            message: 'x', 
        }]);
    });
});
