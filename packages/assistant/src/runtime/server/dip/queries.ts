import type { UseCase } from '../../shared/types';
import { DipError, ToolError } from '../errors';
import type { IDipClient, IQueryRecord } from '../types';
import {
    canonicaliseCriteria,
    createQueryCard,
    criteriaWithDisplays,
    findMissingEchoDisplay,
    translateCriteria,
    validateCriteriaShape,
} from './criteria';
import type { 
    IDipQuery, 
    IPatientMatchCollection, 
    IRunQueryResult, 
    QueryToolContext, 
    SimplifiedCriteria, 
} from './types';

const TOTAL_TTL_MS = 10 * 60 * 1000;
const totalLoads = new Map<UseCase, {
    expiresAt: number; 
    promise: Promise<number>; 
    value?: number 
}>();

function isStatus(error: unknown, status: number): boolean {
    return error instanceof DipError && error.status === status;
}

async function submit(ctx: QueryToolContext, criteria?: Record<string, unknown>): Promise<IDipQuery | undefined> {
    try {
        return await ctx.dip.post<IDipQuery>(`${ctx.useCase}/queries`, {
            mode: { code: 'local' },
            ...(criteria === undefined ? {} : { criteria }),
        }, { signal: ctx.signal });
    } catch (error) {
        if (isStatus(error, 404)) {
            return undefined;
        }

        throw error;
    }
}

async function count(ctx: QueryToolContext, queryId: string): Promise<number> {
    try {
        const result = await ctx.dip.get<IPatientMatchCollection>(`${ctx.useCase}/queries/${queryId}/patient-matches`, {
            query: { limit: 0 },
            signal: ctx.signal,
        });

        return result.size;
    } catch (error) {
        if (isStatus(error, 403)) {
            throw new ToolError(`The user lacks ${ctx.useCase}_result_summary_read. Ask an administrator to grant this permission before running aggregate queries.`);
        }

        throw error;
    }
}

async function loadTotal(ctx: QueryToolContext): Promise<number> {
    const query = await submit(ctx, ctx.useCase === 'rd' ? {} : undefined);

    if (!query) {
        throw new Error('The DIP denominator query returned no results');
    }

    try {
        return await count(ctx, query.id);
    } finally {
        await ctx.dip.delete(`${ctx.useCase}/queries/${query.id}`).catch(() => undefined);
    }
}

export async function getSiteTotal(ctx: QueryToolContext): Promise<number> {
    const cached = totalLoads.get(ctx.useCase);

    if (cached && cached.expiresAt > Date.now()) {
        return cached.promise;
    }

    const entry: {
        expiresAt: number; 
        promise: Promise<number>; 
        value?: number 
    } = {
        expiresAt: Date.now() + TOTAL_TTL_MS,
        // Shared by concurrent callers: one user's cancel must not fail the others (the client timeout still applies).
        promise: loadTotal({ ...ctx, signal: new AbortController().signal }),
    };

    totalLoads.set(ctx.useCase, entry);

    try {
        const total = await entry.promise;

        entry.value = total;

        return total;
    } catch (error) {
        if (totalLoads.get(ctx.useCase) === entry) {
            totalLoads.delete(ctx.useCase);
        }

        throw error;
    }
}

/** The site total, or undefined when it cannot be loaded: a count stays valid without its denominator. */
async function siteTotalIfKnown(ctx: QueryToolContext): Promise<number | undefined> {
    try {
        return await getSiteTotal(ctx);
    } catch {
        return undefined;
    }
}

export function getCachedSiteTotal(useCase: UseCase): number | undefined {
    const cached = totalLoads.get(useCase);

    if (!cached || cached.expiresAt <= Date.now()) {
        return undefined;
    }

    return cached.value;
}

async function checkEcho(ctx: QueryToolContext, query: IDipQuery): Promise<void> {
    const missing = findMissingEchoDisplay(query.criteria);

    if (!missing) {
        return;
    }

    await ctx.dip.delete(`${ctx.useCase}/queries/${query.id}`).catch(() => undefined);

    throw new ToolError(`DIP did not recognise the code "${missing}" (its echo has no display). Call lookup_code and replace it with a valid code.`);
}

function percentOf(count: number, total: number | undefined): { percent?: number } {
    return total ? { percent: count / total * 100 } : {};
}

/** Sends the record's latest card and keeps its statement for later turns' prompts. */
async function emitCard(ctx: QueryToolContext, record: IQueryRecord, query?: IDipQuery) {
    const displayed = await criteriaWithDisplays(ctx as any, record.criteria as SimplifiedCriteria, query?.criteria);
    const card = createQueryCard(record, displayed, query?.expiresAfter ?? 600);

    record.statement = card.statement;
    ctx.emit({ type: 'query', card });

    return { card, displayed };
}

export async function executeQuery(ctx: QueryToolContext, input: SimplifiedCriteria): Promise<IRunQueryResult> {
    validateCriteriaShape(ctx.useCase, input);

    const criteria = await canonicaliseCriteria(ctx, input);
    const query = await submit(ctx, translateCriteria(ctx.useCase, criteria));
    const handle = `q${ctx.state.nextHandle++}`;

    if (!query) {
        const total = await siteTotalIfKnown(ctx);
        const record: IQueryRecord = {
            handle,
            useCase: ctx.useCase,
            criteria,
            queryId: '',
            count: 0,
            total,
            updatedAt: Date.now(),
        };

        ctx.state.queries[handle] = record;

        const { card, displayed } = await emitCard(ctx, record);

        return {
            handle, 
            count: 0, 
            total, 
            ...percentOf(0, total),
            criteria: displayed, 
            statement: card.statement, 
        };
    }

    await checkEcho(ctx, query);

    let matchCount: number;

    try {
        matchCount = await count(ctx, query.id);
    } catch (error) {
        await ctx.dip.delete(`${ctx.useCase}/queries/${query.id}`).catch(() => undefined);

        throw error;
    }

    const total = await siteTotalIfKnown(ctx);
    const record: IQueryRecord = {
        handle,
        useCase: ctx.useCase,
        criteria,
        queryId: query.id,
        count: matchCount,
        total,
        updatedAt: Date.now(),
    };

    ctx.state.queries[handle] = record;

    const { card, displayed } = await emitCard(ctx, record, query);

    return {
        handle, 
        count: matchCount, 
        total, 
        ...percentOf(matchCount, total),
        criteria: displayed, 
        statement: card.statement, 
    };
}

/**
 * Makes sure the record's DIP session exists and re-sends its card with the renewed expiry.
 * An expired session is re-created from the stored criteria (validated again); when that
 * finds nothing, the record becomes a zero-match record with its card, and a ToolError follows.
 */
export async function ensureLiveQuery(ctx: QueryToolContext, record: IQueryRecord): Promise<IDipQuery> {
    let live: IDipQuery | undefined;

    try {
        live = await ctx.dip.get<IDipQuery>(`${ctx.useCase}/queries/${record.queryId}`, { signal: ctx.signal });
    } catch (error) {
        if (!isStatus(error, 404)) {
            throw error;
        }
    }

    if (live) {
        await emitCard(ctx, record, live);

        return live;
    }

    const criteria = await canonicaliseCriteria(ctx, record.criteria as SimplifiedCriteria);
    const query = await submit(ctx, translateCriteria(ctx.useCase, criteria));

    record.criteria = criteria;

    if (!query) {
        record.queryId = '';
        record.count = 0;
        record.total = await siteTotalIfKnown(ctx);
        record.updatedAt = Date.now();
        await emitCard(ctx, record);

        throw new ToolError(`The stored criteria for ${record.handle} no longer return any matches. Call run_query with revised criteria.`);
    }

    await checkEcho(ctx, query);
    record.queryId = query.id;
    record.count = await count(ctx, query.id);
    record.total = await siteTotalIfKnown(ctx);
    record.updatedAt = Date.now();
    await emitCard(ctx, record, query);

    return query;
}

export function resetQueryCaches(): void {
    totalLoads.clear();
}

export async function deleteQuery(dip: IDipClient, useCase: UseCase, queryId: string, signal?: AbortSignal): Promise<void> {
    await dip.delete(`${useCase}/queries/${queryId}`, { signal });
}
