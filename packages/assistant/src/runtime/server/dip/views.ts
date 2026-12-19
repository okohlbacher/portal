import type { IDistributionCard, IResultRow, ITableCard } from '../../shared/types';
import type { IQueryRecord } from '../types';
import type {
    ICoding,
    IDistribution,
    IDistributionElement,
    IDistributionViewResult,
    ITableViewResult,
    IViewReduction,
    QueryToolContext,
} from './types';

export const VIEW_PARTS = {
    mtb: {
        demographics: ['gender', 'age', 'site'],
        'tumor-diagnostics': ['entities', 'morphologies'],
        medication: ['recommendations', 'therapies'],
        'gene-alterations': ['alterations'],
        'therapy-responses': ['responses'],
        'survival-statistics': ['median'],
    },
    rd: {
        demographics: ['gender', 'age', 'site'],
        diagnostics: ['diagnoses', 'hpo'],
    },
} as const;

export const DEFAULT_VIEW_PARTS = {
    mtb: {
        demographics: 'gender',
        'tumor-diagnostics': 'entities',
        medication: 'recommendations',
        'gene-alterations': 'alterations',
        'therapy-responses': 'responses',
        'survival-statistics': 'median',
    },
    rd: {
        demographics: 'gender',
        diagnostics: 'diagnoses',
    },
} as const;

interface IViewOptions {
    view: string;
    part: string;
    survival?: { type: 'os' | 'pfs'; grouping: 'none' | 'tumor-entity' | 'treatment-obtained' | 'therapy' };
}

interface IDemographics {
    genderDistribution: IDistribution;
    ageDistribution: IDistribution;
    siteDistribution: IDistribution;
}

interface IKeyInfo {
    key: string;
    label: string;
}

function isCoding(value: unknown): value is ICoding {
    return Boolean(value && typeof value === 'object' && typeof (value as ICoding).code === 'string');
}

function keyInfo(key: unknown): IKeyInfo {
    if (typeof key === 'string') {
        return { key, label: key };
    }

    if (Array.isArray(key)) {
        const parts = key.map(keyInfo);

        return {
            key: parts.map((part) => part.key).join('+'),
            label: parts.map((part) => part.label).join(' + '),
        };
    }

    if (isCoding(key)) {
        return { key: key.code, label: key.display ?? key.code };
    }

    if (key && typeof key === 'object' && 'min' in key && 'max' in key) {
        const interval = key as { min: number; max: number };

        return { key: `${interval.min}-${interval.max}`, label: `${interval.min}–${interval.max} Jahre` };
    }

    const text = String(key);

    return { key: text, label: text };
}

function percent(count: number, total: number): number {
    return total > 0 ? count / total * 100 : 0;
}

function distributionResult(
    ctx: QueryToolContext,
    record: IQueryRecord,
    options: IViewOptions,
    distribution: IDistribution,
    title: string,
    keyLabel: string,
    unit: string,
    denominator: string,
    keepOrder = false,
    flatten = false,
): IViewReduction {
    const source = flatten ?
        distribution.elements.flatMap((element) => element.children?.length ? element.children : [element]) :
        distribution.elements;
    const elements = source.filter((element): element is IDistributionElement => Boolean(element && typeof element === 'object' && element.value));
    const sorted = keepOrder ? elements : [...elements].sort((a, b) => b.value.count - a.value.count);
    const rows: IResultRow[] = sorted.slice(0, 20).map((element) => {
        const info = keyInfo(element.key);

        return {
            ...info,
            count: element.value.count,
            percent: percent(element.value.count, distribution.total),
        };
    });
    const rest = sorted.slice(20).reduce((sum, element) => sum + element.value.count, 0);
    const result: IDistributionViewResult = {
        kind: 'distribution',
        handle: record.handle,
        view: options.view,
        part: options.part,
        unit,
        total: distribution.total,
        denominator,
        rows,
        ...(sorted.length > 20 ? { other: { count: rest, percent: percent(rest, distribution.total) } } : {}),
    };
    const card: IDistributionCard = {
        kind: 'distribution',
        useCase: ctx.useCase,
        handle: record.handle,
        queryId: record.queryId,
        view: options.view,
        title,
        keyLabel,
        unit,
        total: distribution.total,
        rows,
        ...(result.other ? { other: result.other } : {}),
    };

    return { result, card };
}

async function demographics(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const data = await ctx.dip.get<IDemographics>(`${ctx.useCase}/queries/${record.queryId}/demographics`, { signal: ctx.signal });
    const unit = ctx.useCase === 'mtb' ? 'Patienten' : 'Fälle';
    const countUnit = ctx.useCase === 'mtb' ? 'patients' : 'cases';
    const settings = {
        gender: [data.genderDistribution, 'Geschlechterverteilung', 'Geschlecht'],
        age: [data.ageDistribution, 'Altersverteilung', 'Altersgruppe'],
        site: [data.siteDistribution, 'Standorte', 'Standort'],
    } as const;
    const [distribution, title, keyLabel] = settings[options.part as keyof typeof settings];

    return distributionResult(
        ctx,
        record,
        options,
        distribution,
        title,
        keyLabel,
        unit,
        `Percentages use all ${distribution.total} matching ${countUnit} as denominator.`,
        options.part === 'age',
    );
}

async function tumorDiagnostics(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const data = await ctx.dip.get<{ overallDistributions: { tumorEntities: IDistribution; tumorMorphologies: IDistribution } }>(
        `mtb/queries/${record.queryId}/tumor-diagnostics`,
        { signal: ctx.signal },
    );
    const entities = options.part === 'entities';
    const distribution = entities ? data.overallDistributions.tumorEntities : data.overallDistributions.tumorMorphologies;

    return distributionResult(
        ctx,
        record,
        options,
        distribution,
        entities ? 'Tumorentitäten' : 'Tumormorphologien',
        entities ? 'Tumorentität' : 'Morphologie',
        'Diagnosen',
        `Percentages use all ${distribution.total} diagnosis or histology codings as denominator.`,
    );
}

async function medication(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const data = await ctx.dip.get<{
        recommendations: { overallDistribution: IDistribution };
        therapies: { overallDistribution: IDistribution };
    }>(`mtb/queries/${record.queryId}/medication`, { signal: ctx.signal });
    const recommendations = options.part === 'recommendations';
    const distribution = recommendations ? data.recommendations.overallDistribution : data.therapies.overallDistribution;
    const unit = recommendations ? 'Empfehlungen' : 'Therapien';

    return distributionResult(
        ctx,
        record,
        options,
        distribution,
        recommendations ? 'Medikamentenempfehlungen' : 'Verabreichte Medikation',
        'Medikation',
        unit,
        `Percentages use all ${distribution.total} ${recommendations ? 'recommendations' : 'therapies'} as denominator; a combination is one row.`,
        false,
        true,
    );
}

function alterationText(alteration: any): string {
    const gene = alteration.gene?.display ?? alteration.gene?.code ?? '';
    const details = [alteration.type, alteration.proteinChange, alteration.copyNumberType, alteration.partner ? `Partner ${alteration.partner.display ?? alteration.partner.code}` : undefined]
        .filter(Boolean).join(' ');

    return `${gene}${details ? ` ${details}` : ''}`;
}

async function geneAlterations(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const data = await ctx.dip.get<{ size: number; entries: any[] }>(`mtb/queries/${record.queryId}/gene-alterations`, {
        query: { sort: '-count', limit: 20 },
        signal: ctx.signal,
    });
    const columns = ['Tumorentität', 'Genveränderung', 'Varianten', 'Davon unterstützend'];
    const rows = data.entries.slice(0, 20).map((entry) => [
        entry.tumorEntity?.display ?? entry.tumorEntity?.code ?? '',
        alterationText(entry.alteration),
        entry.count,
        entry.supportingCount,
    ]);
    const result: ITableViewResult = {
        kind: 'table',
        handle: record.handle,
        view: options.view,
        part: options.part,
        unit: 'Varianten',
        distinctCombinations: data.size,
        columns,
        rows,
        note: [
            'Rows are the 20 most frequent tumour-entity/alteration combinations; the Varianten column counts variant occurrences per row.',
            'distinctCombinations is the number of different entity/alteration combinations, not a number of variants or patients.',
            'The total number of variant occurrences is not available, and no percentages are calculated.',
        ].join(' '),
    };
    const card: ITableCard = {
        kind: 'table',
        useCase: ctx.useCase,
        handle: record.handle,
        queryId: record.queryId,
        view: options.view,
        title: 'Genveränderungen',
        unit: 'Varianten',
        columns,
        rows,
        note: 'Nach Häufigkeit sortiert; höchstens 20 aggregierte Zeilen.',
    };

    return { result, card };
}

async function therapyResponses(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const data = await ctx.dip.get<{ entries: { responseDistribution: IDistribution }[] }>(
        `mtb/queries/${record.queryId}/therapy-responses`,
        { signal: ctx.signal },
    );
    const counts = new Map<string, number>();
    let total = 0;

    for (const entry of data.entries) {
        for (const element of entry.responseDistribution?.elements ?? []) {
            const info = keyInfo(element.key);

            counts.set(info.key, (counts.get(info.key) ?? 0) + element.value.count);
            total += element.value.count;
        }
    }

    const distribution: IDistribution = {
        total,
        elements: [...counts].map(([key, count]) => ({ key, value: { count, percent: percent(count, total) } })),
    };

    const reduction = distributionResult(
        ctx,
        record,
        options,
        distribution,
        'Therapieansprechen',
        'RECIST',
        'Ansprechbewertungen',
        `Percentages use all ${total} counted response assessments as denominator.`,
    );

    reduction.result.note = [
        'Counts are response assessments, not patients.',
        'DIP counts the latest response of a therapy once per supporting alteration of its recommendation, so one therapy can be counted several times (for example once per gene of a CNV or fusion).',
        'Therapies without supporting variants are missing.',
    ].join(' ');

    return reduction;
}

async function survival(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const survival = options.survival ?? { type: 'os' as const, grouping: 'treatment-obtained' as const };
    const data = await ctx.dip.get<{ data: { key: string; value: { medianSurvivalTime: number } }[] }>(
        `mtb/queries/${record.queryId}/survival-statistics`,
        { query: { type: survival.type, grouping: survival.grouping }, signal: ctx.signal },
    );
    const columns = ['Gruppe', 'Median (Tage)'];
    const rows = data.data.slice(0, 20).map((group) => [group.key, group.value.medianSurvivalTime]);
    const note = 'Median 0 = nicht erreicht';
    const result: ITableViewResult = {
        kind: 'table',
        handle: record.handle,
        view: options.view,
        part: options.part,
        unit: 'Tage',
        total: data.data.length,
        columns,
        rows,
        note: `${note}. The median is 0 when it was not reached; this view contains no patient counts.`,
    };
    const card: ITableCard = {
        kind: 'table',
        useCase: ctx.useCase,
        handle: record.handle,
        queryId: record.queryId,
        view: options.view,
        title: survival.type === 'os' ? 'Gesamtüberleben' : 'Progressionsfreies Überleben',
        unit: 'Tage',
        columns,
        rows,
        note,
    };

    return { result, card };
}

async function rdDiagnostics(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    const data = await ctx.dip.get<{ overallDistributions: { diagnoses: IDistribution; hpoTerms: IDistribution } }>(
        `rd/queries/${record.queryId}/diagnostics`,
        { signal: ctx.signal },
    );
    const diagnoses = options.part === 'diagnoses';
    const distribution = diagnoses ? data.overallDistributions.diagnoses : data.overallDistributions.hpoTerms;

    return distributionResult(
        ctx,
        record,
        options,
        distribution,
        diagnoses ? 'Diagnosekodierungen' : 'HPO-Merkmale',
        diagnoses ? 'Diagnose' : 'HPO-Merkmal',
        diagnoses ? 'Diagnosen' : 'HPO-Merkmale',
        `Percentages use all ${distribution.total} ${diagnoses ? 'diagnosis' : 'HPO'} code occurrences as denominator, not the number of cases.`,
    );
}

export async function reduceView(ctx: QueryToolContext, record: IQueryRecord, options: IViewOptions): Promise<IViewReduction> {
    if (options.view === 'demographics') {
        return demographics(ctx, record, options);
    }

    if (ctx.useCase === 'rd') {
        return rdDiagnostics(ctx, record, options);
    }

    if (options.view === 'tumor-diagnostics') {
        return tumorDiagnostics(ctx, record, options);
    }

    if (options.view === 'medication') {
        return medication(ctx, record, options);
    }

    if (options.view === 'gene-alterations') {
        return geneAlterations(ctx, record, options);
    }

    if (options.view === 'therapy-responses') {
        return therapyResponses(ctx, record, options);
    }

    return survival(ctx, record, options);
}
