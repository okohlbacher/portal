// @vitest-environment node
import { 
    beforeEach, 
    describe, 
    expect, 
    it, 
} from 'vitest';
import queryFixture from '../../../fixtures/mtb/query-a-diagnosis-C34.json';
import demographicsFixture from '../../../fixtures/mtb/view-demographics.json';
import survivalFixture from '../../../fixtures/mtb/view-survival-statistics-default.json';
import { resetCatalogCache } from '../../../../src/runtime/server/catalog';
import { resetQueryCaches } from '../../../../src/runtime/server/dip/queries';
import { DipError, ToolError } from '../../../../src/runtime/server/errors';
import { createGetViewTool } from '../../../../src/runtime/server/tools/get-view';
import { catalogFixture } from './catalog-fixtures';
import { createToolContext } from './context';
import { createFakeDip } from './fake';

function seedContext(dip: any, queryId = 'query-old') {
    const { ctx, emitted } = createToolContext(dip);

    ctx.state.queries.q1 = {
        handle: 'q1',
        useCase: 'mtb',
        criteria: { diagnoses: ['C34'] },
        queryId,
        count: 312,
        total: 10329,
        updatedAt: Date.now(),
    };
    ctx.state.nextHandle = 2;

    return { ctx, emitted };
}

interface IViewFakeOptions {
    newCount?: number;
    resubmitEmpty?: boolean;
}

function viewFake(expired = false, options: IViewFakeOptions = {}) {
    return createFakeDip((call) => {
        if (call.path === 'coding/codesystems') {
            return catalogFixture(call.path, call.options.query?.uri as string | undefined);
        }

        if (call.method === 'GET' && call.path === 'mtb/queries/query-old') {
            if (expired) {
                throw new DipError(404, 'Invalid Query ID');
            }

            return { ...queryFixture.response.body, id: 'query-old' };
        }

        if (call.method === 'GET' && call.path === 'mtb/queries/query-new') {
            return { ...queryFixture.response.body, id: 'query-new' };
        }

        if (call.method === 'POST' && call.path === 'mtb/queries') {
            const total = (call.body as any).criteria === undefined;

            if (!total && options.resubmitEmpty) {
                throw new DipError(404, 'Query returned no results');
            }

            return {
                ...queryFixture.response.body, 
                id: total ? 'query-total' : 'query-new', 
                ...(total ? { criteria: undefined } : {}), 
            };
        }

        if (call.method === 'GET' && call.path.endsWith('/patient-matches')) {
            if (call.path.includes('query-total')) {
                return { size: 10329, entries: [] };
            }

            return { size: call.path.includes('query-new') ? (options.newCount ?? 312) : 312, entries: [] };
        }

        if (call.method === 'DELETE') {
            return {};
        }

        if (call.method === 'GET' && call.path.endsWith('/demographics')) {
            return demographicsFixture.response.body;
        }

        if (call.method === 'GET' && call.path.endsWith('/survival-statistics')) {
            return survivalFixture.response.body;
        }

        throw new Error(`Unexpected ${call.method} ${call.path}`);
    });
}

describe('get_view', () => {
    beforeEach(() => {
        resetCatalogCache();
        resetQueryCaches();
    });

    it('reduces a distribution to 20 rows plus other', async () => {
        const { dip, calls } = viewFake();
        const { ctx, emitted } = seedContext(dip);
        const body = structuredClone(demographicsFixture.response.body);

        body.genderDistribution = {
            total: 25,
            elements: Array.from({ length: 25 }, (_, index) => ({
                key: { code: `group-${index + 1}`, display: `Gruppe ${index + 1}` },
                value: { count: 1, percent: 4 },
            })),
        };

        const original = dip.get;

        dip.get = (path, options) => path.endsWith('/demographics') ? Promise.resolve(body) : original(path, options);

        const result = await createGetViewTool().run(ctx, {
            handle: 'q1', 
            view: 'demographics', 
            part: 'gender', 
        }) as any;

        expect(result.rows).toHaveLength(20);
        expect(result.other).toEqual({ count: 5, percent: 20 });
        expect(result).toMatchObject({ unit: 'Patienten', total: 25 });
        expect(emitted.find((event) => event.type === 'result')).toMatchObject({ card: { kind: 'distribution', title: 'Geschlechterverteilung' } });
        expect(calls.some((call) => call.path.endsWith('/patient-matches') && call.options.query?.limit !== 0)).toBe(false);
        expect(JSON.stringify({ result, emitted })).not.toMatch(/patient-record|patientId|patientMatches/);
    });

    it('re-submits an expired query on the same handle and emits a fresh card', async () => {
        const { dip, calls } = viewFake(true);
        const { ctx, emitted } = seedContext(dip);
        const result = await createGetViewTool().run(ctx, {
            handle: 'q1', 
            view: 'demographics', 
            part: 'gender', 
        }) as any;

        expect(result.handle).toBe('q1');
        expect(ctx.state.queries.q1.queryId).toBe('query-new');
        expect(calls.some((call) => call.method === 'POST' && (call.body as any).criteria?.tumorEntities)).toBe(true);
        expect(emitted[0]).toMatchObject({
            type: 'query',
            card: {
                handle: 'q1', 
                queryId: 'query-new', 
                url: '/mtb/query/query-new/summary', 
            }, 
        });
        expect(emitted[1]).toMatchObject({ type: 'result', card: { queryId: 'query-new' } });
    });

    it('rejects unknown, cross-use-case, and zero-match handles', async () => {
        const { dip } = viewFake();
        const { ctx } = seedContext(dip);

        await expect(createGetViewTool().run(ctx, { handle: 'q9', view: 'demographics' })).rejects.toThrow(ToolError);
        ctx.state.queries.q1.useCase = 'rd';
        await expect(createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' })).rejects.toThrow('Unknown handle');
        ctx.state.queries.q1.useCase = 'mtb';
        ctx.state.queries.q1.count = 0;
        ctx.state.queries.q1.queryId = '';
        await expect(createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' })).rejects.toThrow('no matches');
    });

    it('reduces survival curves to median rows without patient data', async () => {
        const { dip, calls } = viewFake();
        const { ctx } = seedContext(dip);
        const result = await createGetViewTool().run(ctx, {
            handle: 'q1',
            view: 'survival-statistics',
            survival: { type: 'os', grouping: 'treatment-obtained' },
        }) as any;

        expect(result.rows).toEqual([
            ['Keine Therapie erhalten (mit Empfehlungen)', 616],
            ['Keine Therapie erhalten (ohne Empfehlungen)', 0],
        ]);
        expect(result.note).toContain('Median 0 = nicht erreicht');
        expect(calls.find((call) => call.path.endsWith('/survival-statistics'))?.options.query).toEqual({
            type: 'os',
            grouping: 'treatment-obtained',
        });
    });

    it('re-sends the query card with a renewed expiry when the session is still live', async () => {
        const { dip } = viewFake();
        const { ctx, emitted } = seedContext(dip);

        await createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' });

        expect(emitted.map((event) => event.type)).toEqual(['query', 'result']);
        expect(emitted[0]).toMatchObject({
            card: {
                handle: 'q1', 
                queryId: 'query-old', 
                url: '/mtb/query/query-old/summary', 
            }, 
        });
        expect(Date.parse((emitted[0] as any).card.expiresAt)).toBeGreaterThan(Date.now() + 590_000);
    });

    it('updates the stored statement when a re-submitted query counts differently', async () => {
        const { dip } = viewFake(true, { newCount: 320 });
        const { ctx, emitted } = seedContext(dip);

        ctx.state.queries.q1.statement = 'Diagnose C34 (inkl. Unterkodes): 312 von 10.329 Patienten';
        await createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' });

        expect(ctx.state.queries.q1.statement).toBe('Diagnose C34 (inkl. Unterkodes): 320 von 10.329 Patienten');
        expect(emitted[0]).toMatchObject({ type: 'query', card: { count: 320, statement: ctx.state.queries.q1.statement } });
    });

    it('emits a zero-match card when the re-submitted query finds nothing', async () => {
        const { dip } = viewFake(true, { resubmitEmpty: true });
        const { ctx, emitted } = seedContext(dip);

        await expect(createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' })).rejects.toThrow('no longer return any matches');
        expect(emitted).toHaveLength(1);
        expect(emitted[0]).toMatchObject({
            type: 'query',
            card: {
                handle: 'q1',
                count: 0,
                queryId: '',
                url: '',
            },
        });
        expect(ctx.state.queries.q1).toMatchObject({
            queryId: '', 
            count: 0, 
            statement: 'Diagnose C34 (inkl. Unterkodes): 0 von 10.329 Patienten', 
        });
    });

    it('validates the stored codes again before re-submitting', async () => {
        const { dip, calls } = viewFake(true);
        const { ctx } = seedContext(dip);

        ctx.state.queries.q1.criteria = { diagnoses: ['c34'] };
        await createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' });
        expect((calls.find((call) => call.method === 'POST' && (call.body as any).criteria)?.body as any).criteria.tumorEntities[0].code).toBe('C34');

        ctx.state.queries.q1.queryId = 'query-old';
        ctx.state.queries.q1.criteria = { diagnoses: ['C34X'] };
        await expect(createGetViewTool().run(ctx, { handle: 'q1', view: 'demographics' })).rejects.toThrow('Unknown icd10gm code');
        expect(calls.filter((call) => call.method === 'POST' && (call.body as any).criteria)).toHaveLength(1);
    });

    it('labels therapy responses as response assessments with the double-count caveat', async () => {
        const { dip } = viewFake();
        const { ctx, emitted } = seedContext(dip);
        const original = dip.get;
        const responses = (elements: [string, number][]) => ({
            responseDistribution: {
                total: elements.reduce((sum, [, count]) => sum + count, 0),
                elements: elements.map(([key, count]) => ({ key, value: { count, percent: 0 } })),
            },
        });

        dip.get = (path, options) => path.endsWith('/therapy-responses') ?
            Promise.resolve({ entries: [responses([['PR', 1], ['PD', 1]]), responses([['PR', 1]])] }) :
            original(path, options);

        const result = await createGetViewTool().run(ctx, { handle: 'q1', view: 'therapy-responses' }) as any;

        expect(result).toMatchObject({ unit: 'Ansprechbewertungen', total: 3 });
        expect(result.note).toContain('not patients');
        expect(result.note).toContain('once per supporting alteration');
        expect(result.note).toContain('Therapies without supporting variants are missing');
        expect(emitted.find((event) => event.type === 'result')).toMatchObject({ card: { unit: 'Ansprechbewertungen' } });
    });

    it('reports the gene-alterations collection size as distinct combinations, not as a variant total', async () => {
        const { dip } = viewFake();
        const { ctx } = seedContext(dip);
        const original = dip.get;

        dip.get = (path, options) => path.endsWith('/gene-alterations') ?
            Promise.resolve({
                size: 3415,
                entries: [{
                    tumorEntity: { code: 'C34', display: 'Lunge' },
                    alteration: {
                        gene: { code: 'HGNC:6407', display: 'KRAS' }, 
                        type: 'SNV', 
                        proteinChange: 'p.Gly12Cys', 
                    },
                    count: 189,
                    supportingCount: 189,
                }],
            }) :
            original(path, options);

        const result = await createGetViewTool().run(ctx, { handle: 'q1', view: 'gene-alterations' }) as any;

        expect(result.distinctCombinations).toBe(3415);
        expect(result).not.toHaveProperty('total');
        expect(result.note).toContain('not a number of variants or patients');
    });
});
