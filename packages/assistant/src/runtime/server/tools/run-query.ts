import { executeQuery } from '../dip/queries';
import type { SimplifiedCriteria } from '../dip/types';
import { ToolError } from '../errors';
import type { ITool } from '../types';
import { 
    mtbCriteriaSchema, 
    rdCriteriaSchema, 
    removeNulls, 
    runQuerySchema, 
} from './schemas';

export function createRunQueryTool(): ITool {
    return {
        name: 'run_query',
        label: 'Abfrage ausführen',
        description: 'Validate simplified criteria, run a local aggregate DIP query, and return a conversation-local q handle with counts. Every proposed code must come from lookup_code. At least one criterion is required. Never use this for single patients.',
        schema: runQuerySchema,
        async run(ctx, args) {
            const cleaned = removeNulls(args.criteria);
            const parsed = (ctx.useCase === 'mtb' ? mtbCriteriaSchema : rdCriteriaSchema).safeParse(cleaned);

            if (!parsed.success) {
                const issues = parsed.error.issues
                    .slice(0, 3)
                    .map((issue) => `${['criteria', ...issue.path].join('.')}: ${issue.message}`)
                    .join('; ');

                throw new ToolError(`The criteria do not match the ${ctx.useCase.toUpperCase()} schema (${issues}). Correct these fields and retry.`);
            }

            return executeQuery(ctx, parsed.data as SimplifiedCriteria);
        },
        summarize(result) {
            const { count } = (result as { count: number });

            return `${new Intl.NumberFormat('de-DE').format(count)} Treffer`;
        },
    };
}
