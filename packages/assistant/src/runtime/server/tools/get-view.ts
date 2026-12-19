import { ensureLiveQuery } from '../dip/queries';
import { DEFAULT_VIEW_PARTS, VIEW_PARTS, reduceView } from '../dip/views';
import { ToolError } from '../errors';
import type { ITool } from '../types';
import { getViewSchema, removeNulls } from './schemas';

export function createGetViewTool(): ITool {
    return {
        name: 'get_view',
        label: 'Ergebnis anzeigen',
        description: 'Return an aggregate distribution or table for a q handle from run_query. Use part to select a distribution. Results contain at most 20 rows and never patient-level entries. Survival requires a valid type/grouping pair.',
        schema: getViewSchema,
        async run(ctx, rawArgs) {
            const args = removeNulls(rawArgs);
            const parts = VIEW_PARTS[ctx.useCase] as Record<string, readonly string[]>;
            const defaults = DEFAULT_VIEW_PARTS[ctx.useCase] as Record<string, string>;

            const allowed = parts[args.view];

            if (!allowed) {
                throw new ToolError(`View "${args.view}" is unavailable for ${ctx.useCase.toUpperCase()}. Available views: ${Object.keys(parts).join(', ')}.`);
            }

            const part = args.part ?? defaults[args.view] ?? '';

            if (!allowed.includes(part)) {
                throw new ToolError(`Part "${part}" is invalid for ${args.view}. Choose one of: ${allowed.join(', ')}.`);
            }

            if (args.survival && args.view !== 'survival-statistics') {
                throw new ToolError('The survival argument is only valid with view="survival-statistics". Remove it or change the view.');
            }

            const record = ctx.state.queries[args.handle];

            if (!record || record.useCase !== ctx.useCase) {
                throw new ToolError(`Unknown handle "${args.handle}" for ${ctx.useCase.toUpperCase()}. Use a handle returned by run_query in this use case.`);
            }

            if (!record.queryId || record.count === 0) {
                throw new ToolError(`Query ${args.handle} has no matches, so no result view exists. Call run_query with broader criteria.`);
            }

            await ensureLiveQuery(ctx, record);

            const { result, card } = await reduceView(ctx, record, {
                view: args.view,
                part,
                ...(args.survival ? { survival: args.survival } : {}),
            });

            ctx.emit({ type: 'result', card });

            return result;
        },
        summarize(result) {
            const rows = (result as { rows: unknown[] }).rows.length;

            return `${rows} aggregierte Zeilen`;
        },
    };
}
