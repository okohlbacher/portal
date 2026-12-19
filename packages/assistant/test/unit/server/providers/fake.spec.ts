// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createFakeProvider } from '../../../../src/runtime/server/providers/fake';
import type { IModelRequest } from '../../../../src/runtime/server/types';

const request: IModelRequest = {
    system: 'test',
    messages: [{ role: 'user', content: 'hello' }],
    tools: [],
};

describe('createFakeProvider', () => {
    it('answers with a fixed German text when no script is given', async () => {
        const provider = createFakeProvider();
        const decision = await provider.next(request);

        expect(decision.type).toBe('answer');

        if (!(decision.type === 'answer')) {
            return;
        }

        expect(decision.text.length).toBeGreaterThan(0);
        expect(decision.text).toMatch(/[ÄÖÜäöüß]|Das|Die|Der/);
    });

    it('plays back a scripted array of decisions in order', async () => {
        const provider = createFakeProvider([
            {
                type: 'tool_calls',
                calls: [{
                    id: '1', 
                    name: 'lookup_code', 
                    arguments: { code: 'C34' }, 
                }], 
            },
            { type: 'answer', text: 'Fertig.' },
        ]);

        const first = await provider.next(request);

        expect(first.type).toBe('tool_calls');

        const second = await provider.next(request);

        expect(second.type).toBe('answer');

        if (second.type === 'answer') {
            expect(second.text).toBe('Fertig.');
        }
    });

    it('repeats the last decision when the script is exhausted', async () => {
        const provider = createFakeProvider([
            { type: 'answer', text: 'immer' },
        ]);

        await provider.next(request);

        const second = await provider.next(request);

        expect(second.type).toBe('answer');

        if (second.type === 'answer') {
            expect(second.text).toBe('immer');
        }
    });

    it('supports a function of the request', async () => {
        const provider = createFakeProvider([
            (req) => ({
                type: 'answer',
                text: ` gesehen: ${req.messages.length}`,
            }),
        ]);
        const decision = await provider.next(request);

        expect(decision.type).toBe('answer');

        if (decision.type === 'answer') {
            expect(decision.text).toContain('1');
        }
    });

    it('has id "fake"', () => {
        expect(createFakeProvider().id).toBe('fake');
    });
});
