import { lookupCatalog } from '../catalog';
import type { ITool } from '../types';
import { lookupCodeSchema } from './schemas';

interface ILookupResult {
    results: { candidates: unknown[] }[];
}

export function createLookupCodeTool(): ITool {
    return {
        name: 'lookup_code',
        label: 'Codes nachschlagen',
        description: 'Find valid catalog codes before run_query. ICD-10-GM, ICD-O-3-M, ATC, ORDO, and Alpha-ID-SE are German; HPO is English; HGNC accepts symbols and aliases. Use INN drug names, not brands. Returns the best candidates per term.',
        schema: lookupCodeSchema,
        async run(ctx, args) {
            return {
                system: args.system,
                results: await lookupCatalog(ctx.dip, args.system, args.terms, args.limit ?? 8),
            };
        },
        summarize(result) {
            const count = (result as ILookupResult).results.reduce((sum, item) => sum + item.candidates.length, 0);

            return `${count} Codevorschläge`;
        },
    };
}
