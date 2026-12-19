// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../../../../src/runtime/server/agent/prompt';

describe('buildSystemPrompt', () => {
    it('tells the model to take the share of the total from the percent value', () => {
        const prompt = buildSystemPrompt('mtb', { queries: {}, nextHandle: 1 });

        expect(prompt).toMatch(/share of the total, use the `percent` value of the run_query result/);
        expect(prompt).toMatch(/Never compute a share/);
    });
});
