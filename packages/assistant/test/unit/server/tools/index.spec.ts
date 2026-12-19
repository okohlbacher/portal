// @vitest-environment node
import { 
    describe, 
    expect, 
    it, 
    vi, 
} from 'vitest';
import { z } from 'zod';
import { createTools } from '../../../../src/runtime/server/tools';
import { getViewSchema, rdCriteriaSchema, runQuerySchema } from '../../../../src/runtime/server/tools/schemas';
import { createToolContext } from './context';

describe('tool contracts', () => {
    it('creates five tools with strict schemas convertible to JSON Schema', () => {
        const tools = createTools();

        expect(tools.map((tool) => tool.name)).toEqual(['describe_data', 'lookup_code', 'run_query', 'get_view', 'cannot_answer']);

        for (const tool of tools) {
            expect(() => z.toJSONSchema(tool.schema, { io: 'input' })).not.toThrow();
            expect(z.toJSONSchema(tool.schema, { io: 'input' })).toMatchObject({ additionalProperties: false });
            expect(tool.description.length).toBeGreaterThan(20);
            expect(tool.label.length).toBeGreaterThan(0);
        }

        expect(tools[0].schema.safeParse({ unexpected: true }).success).toBe(false);
    });

    it('adds the patient tools only in care mode, and similarity only with its permission', () => {
        expect(createTools({ care: false, similarity: true }).map((tool) => tool.name)).not.toContain('find_patient');
        expect(createTools({ care: true }).map((tool) => tool.name)).toEqual([
            'describe_data', 
            'lookup_code', 
            'run_query', 
            'get_view', 
            'find_patient', 
            'get_patient_record', 
            'cannot_answer',
        ]);

        const care = createTools({ care: true, similarity: true });

        expect(care.map((tool) => tool.name)).toContain('find_similar_patients');

        for (const tool of care) {
            expect(z.toJSONSchema(tool.schema, { io: 'input' })).toMatchObject({ additionalProperties: false });
        }

        expect(care.find((tool) => tool.name === 'cannot_answer')?.answer?.({ reason: '' })).not.toContain('aggregierten');
    });

    it('points describe_data to care mode only where the site offers it', async () => {
        const { ctx } = createToolContext({
            get: vi.fn(),
            post: vi.fn(),
            put: vi.fn(),
            delete: vi.fn(),
        });
        const limitations = async (options: Parameters<typeof createTools>[0]) => {
            const tool = createTools(options).find((item) => item.name === 'describe_data')!;

            return (await tool.run(ctx, {}) as { limitations: string }).limitations;
        };

        expect(await limitations({})).toContain('Only aggregates are available; single-patient questions and treatment recommendations cannot be answered.');
        expect(await limitations({})).not.toContain('care-mode');
        expect(await limitations({ careAvailable: true })).toContain('single patients need the care-mode tools');
        expect(await limitations({ care: true, careAvailable: true })).toContain('single patients need the care-mode tools');
    });

    it('accepts only valid survival type/grouping pairs', () => {
        expect(getViewSchema.safeParse({
            handle: 'q1', 
            view: 'survival-statistics', 
            survival: { type: 'os', grouping: 'therapy' },
        }).success).toBe(false);
        expect(getViewSchema.safeParse({
            handle: 'q1', 
            view: 'survival-statistics', 
            survival: { type: 'pfs', grouping: 'therapy' },
        }).success).toBe(true);
    });

    it('acknowledges cannot_answer without an API call', async () => {
        const tool = createTools().find((item) => item.name === 'cannot_answer')!;
        const { ctx } = createToolContext({
            get: vi.fn(), 
            post: vi.fn(), 
            put: vi.fn(), 
            delete: vi.fn(),
        });

        await expect(tool.run(ctx, { reason: 'Single patient requested', suggestion: 'Ask for an aggregate' })).resolves.toEqual({ acknowledged: true });
        expect(ctx.dip.get).not.toHaveBeenCalled();
        expect(ctx.dip.post).not.toHaveBeenCalled();
    });

    it('explains that RD ORPHA and ICD-10-GM diagnoses expand while Alpha-ID-SE is exact', async () => {
        const tool = createTools().find((item) => item.name === 'describe_data')!;
        const { ctx } = createToolContext({
            get: vi.fn(),
            post: vi.fn(),
            put: vi.fn(),
            delete: vi.fn(),
        }, 'rd');
        const result = await tool.run(ctx, {}) as { criteria: string };

        for (const text of [result.criteria, rdCriteriaSchema.shape.diagnoses.description!]) {
            expect(text).toContain('expand to all descendants');
            expect(text).toContain('not an exact prevalence');
            expect(text).toContain('Alpha-ID-SE codes match exactly');
        }
    });

    it('still describes both criteria shapes to the model', () => {
        const schema = z.toJSONSchema(runQuerySchema) as any;

        expect(schema.properties.criteria.anyOf).toHaveLength(2);
        expect(schema.properties.criteria).not.toHaveProperty('default');
    });
});
