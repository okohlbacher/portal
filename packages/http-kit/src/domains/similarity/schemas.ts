import { z } from 'zod';

export const useCaseSchema = z.enum(['MTB', 'RD']);
export const sortModeSchema = z.enum(['LABEL', 'SCORE']);
export const featureStateSchema = z.enum(['ON', 'MUST', 'IGNORE']);
export const canonicalFeatureStateSchema = z.enum(['MUST', 'IGNORE']);
export const parameterKindSchema = z.string();
export const aggregationKindSchema = z.string();
export const visibilitySchema = z.enum(['USER', 'ADVANCED', 'HIDDEN']);
export const constraintKindSchema = z.enum(['AT_LEAST_ONE_TRUE']);
export const scaleKindSchema = z.enum(['UNIT_INTERVAL', 'PERCENTILE', 'NONE']);
export const labelToneSchema = z.enum(['NONE', 'LOW', 'MEDIUM', 'HIGH']);
export const relationToneSchema = z.enum(['EXACT', 'PARTIAL', 'NONE', 'CONFLICT']);
export const noteToneSchema = z.enum(['INFO', 'WARN', 'CONFLICT']);
export const resourcesSchema = z.record(z.string(), z.string());
export const extraSchema = z.record(z.string(), z.unknown()).nullable();
export const parameterValuesSchema = z.record(z.string(), z.unknown());
export const featureStatesSchema = z.record(z.string(), canonicalFeatureStateSchema);

/** Creates similarity schemas with optional use-case summary and overview validators. */
export function createSimilaritySchemas<
    S extends z.ZodType = z.ZodRecord<z.ZodString, z.ZodUnknown>,
    O extends z.ZodType = z.ZodRecord<z.ZodString, z.ZodUnknown>,
>(options: {
    summary? : S,
    overview? : O
} = {}) {
    const { object } = z;
    const summary = (options.summary ?? z.record(z.string(), z.unknown())) as S;
    const overview = (options.overview ?? z.record(z.string(), z.unknown())) as O;
    const summarySchema = summary;
    const overviewSchema = overview;
    const coded = object({ code: z.string(), display: z.string() });
    const limits = object({ maxLimit: z.number().int(), defaultLimit: z.number().int() });
    const parameterOption = object({ value: z.unknown(), label: z.string() });
    const enabledWhen = object({ parameter: z.string(), notEquals: z.unknown() });
    const parameterSpec = object({
        id: z.string(),
        kind: parameterKindSchema,
        modality: z.string().nullable(),
        label: z.string(),
        description: z.string().nullable(),
        unit: z.string().nullable(),
        options: z.array(parameterOption).nullable(),
        ordered: z.boolean(),
        min: z.number().nullable(),
        max: z.number().nullable(),
        step: z.number().nullable(),
        default: z.unknown(),
        visibility: visibilitySchema,
        enabledWhen: enabledWhen.nullable(),
    });
    const constraint = object({
        kind: constraintKindSchema,
        parameters: z.array(z.string()),
        text: z.string(),
    });
    const modality = object({
        id: z.string(),
        label: z.string(),
        icon: z.string(),
    });
    const modalityScale = object({ kind: scaleKindSchema, text: z.string().nullable() });
    const preset = object({
        id: z.string(),
        label: z.string(),
        sortMode: sortModeSchema,
        values: parameterValuesSchema,
        hasDefaultFeatureStates: z.boolean(),
    });
    const label = object({
        id: z.string(),
        rank: z.number().int(),
        text: z.string(),
        symbol: z.string(),
        tone: labelToneSchema,
    });
    const aggregation = object({
        kind: aggregationKindSchema,
        stepWeights: z.array(z.number().int()).nullable(),
        poolListSize: z.number().int().nullable(),
        localRerankBlockedBy: z.array(z.string()),
    });
    const featureStateSpec = object({ states: z.array(canonicalFeatureStateSchema), maxMust: z.number().int() });
    const metricDescriptor = object({
        id: z.string(),
        version: z.string(),
        label: z.string(),
        description: z.string(),
        exhaustive: z.boolean(),
        modalities: z.array(modality),
        modalityScale,
        parameters: z.array(parameterSpec),
        constraints: z.array(constraint),
        presets: z.array(preset),
        labels: z.array(label),
        hitMinRank: z.number().int(),
        defaultMinLabel: z.string(),
        aggregation,
        featureStates: featureStateSpec,
        resources: resourcesSchema,
    });
    const config = object({
        contract: z.string(),
        useCase: useCaseSchema,
        defaultMetric: z.string(),
        metrics: z.array(metricDescriptor),
        filters: z.array(parameterSpec),
        filterConstraints: z.array(constraint),
        limits,
    });
    const effectiveProfile = object({
        metric: z.string(),
        preset: z.string(),
        parameters: parameterValuesSchema,
        featureStates: featureStatesSchema,
        minLabel: z.string(),
        limit: z.number().int(),
    });
    const queryFeature = object({
        id: z.string(),
        modality: z.string().nullable(),
        display: z.string(),
        group: z.string().nullable(),
        state: featureStateSchema,
        active: z.boolean(),
        settable: z.boolean(),
        extra: extraSchema,
    });
    const warning = object({
        code: z.string(),
        text: z.string(),
        items: z.array(z.string()),
    });
    const searchRequest = object({
        contract: z.string(),
        useCase: useCaseSchema,
        indexPatientId: z.string(),
        metric: z.string().nullish(),
        preset: z.string().nullish(),
        parameters: parameterValuesSchema,
        featureStates: z.record(z.string(), featureStateSchema).nullish(),
        minLabel: z.string().nullish(),
        limit: z.number().int().nullish(),
    });
    const featureRef = object({
        id: z.string().nullable(),
        display: z.string(),
        code: z.string().nullable(),
        detail: z.string().nullable(),
    });
    const relation = object({
        code: z.string(),
        text: z.string(),
        tone: relationToneSchema,
        level: z.number().int().nullable(),
    });
    const match = object({
        query: featureRef.nullable(),
        candidate: featureRef.nullable(),
        relation: relation.nullable(),
        score: z.number().nullable(),
        inRow: z.boolean(),
        group: z.string().nullable(),
    });
    const fact = object({
        key: z.string(),
        label: z.string(),
        query: coded.nullable(),
        candidate: coded.nullable(),
        score: z.number().nullable(),
        used: z.boolean(),
        inRow: z.boolean(),
        group: z.string().nullable(),
    });
    const note = object({
        code: z.string(),
        text: z.string(),
        tone: noteToneSchema,
        inRow: z.boolean(),
        group: z.string().nullable(),
    });
    const explanation = object({
        matches: z.array(match),
        facts: z.array(fact),
        notes: z.array(note),
        extra: extraSchema,
    });
    const modalityScore = object({
        modality: z.string(),
        order: z.number().int(),
        s: z.number().nullable(),
        g: z.number().nullable(),
        assessable: z.boolean(),
        step: z.number().int().nullable(),
        w: z.number().int().nullable(),
        contribution: z.number().nullable(),
        explanation,
    });
    const row = object({
        patientId: z.string(),
        rank: z.number().int(),
        label: z.string(),
        S: z.number(),
        C: z.number().nullable(),
        explanation: explanation.nullable(),
        modalities: z.array(modalityScore),
        summary: summarySchema,
    });
    const rowMatch = object({
        display: z.string().nullable(),
        relation: z.string().nullable(),
        tone: relationToneSchema,
    });
    const rowFact = object({
        label: z.string(),
        query: z.string().nullable(),
        candidate: z.string().nullable(),
    });
    const rowNote = object({ text: z.string(), tone: noteToneSchema });
    const rowItems = object({
        matches: z.array(rowMatch),
        facts: z.array(rowFact),
        notes: z.array(rowNote),
    });
    const compactModalityScore = object({
        modality: z.string(),
        s: z.number().nullable(),
        g: z.number().nullable(),
        assessable: z.boolean(),
        step: z.number().int().nullable(),
        w: z.number().int().nullable(),
        contribution: z.number().nullable(),
        rowItems,
    });
    const compactRow = object({
        patientId: z.string(),
        rank: z.number().int(),
        label: z.string(),
        S: z.number(),
        C: z.number().nullable(),
        rowItems: rowItems.nullable(),
        modalities: z.array(compactModalityScore),
        summary: summarySchema,
    });
    const explanationRequest = object({
        ...searchRequest.shape,
        rerank: parameterValuesSchema,
        patientId: z.string(),
    });
    const explanationResult = object({
        contract: z.string(),
        useCase: useCaseSchema,
        indexPatientId: z.string(),
        metric: z.string(),
        request: effectiveProfile,
        row,
    });
    const counts = object({
        checked: z.number().int(),
        eligible: z.number().int().nullable(),
        returned: z.number().int(),
        byLabel: z.record(z.string(), z.number().int()).nullable(),
    });
    const pool = object({
        entries: z.array(compactRow),
        outsideByLabel: z.record(z.string(), z.number().int()),
        aggregation: extraSchema,
    });
    const indexPatientView = object({
        contract: z.string(),
        useCase: useCaseSchema,
        patientId: z.string(),
        metric: z.string(),
        resources: resourcesSchema,
        defaultPreset: z.string(),
        request: effectiveProfile,
        presetFeatureStates: z.record(z.string(), featureStatesSchema),
        queryFeatures: z.array(queryFeature),
        queryAssessable: z.record(z.string(), z.boolean()),
        labelLegend: z.string().nullable(),
        warnings: z.array(warning),
        patient: summarySchema,
    });
    const searchResult = object({
        contract: z.string(),
        useCase: useCaseSchema,
        indexPatientId: z.string(),
        metric: z.string(),
        resources: resourcesSchema,
        request: effectiveProfile,
        queryFeatures: z.array(queryFeature),
        queryAssessable: z.record(z.string(), z.boolean()),
        labelLegend: z.string().nullable(),
        counts,
        overview: overviewSchema.nullable(),
        pool: pool.nullable(),
        results: z.array(compactRow),
        warnings: z.array(warning),
    });

    return {
        config,
        indexPatientView,
        searchRequest,
        searchResult,
        coded,
        limits,
        parameterOption,
        enabledWhen,
        parameterSpec,
        constraint,
        modality,
        modalityScale,
        preset,
        label,
        aggregation,
        featureStateSpec,
        metricDescriptor,
        effectiveProfile,
        queryFeature,
        warning,
        featureRef,
        relation,
        match,
        fact,
        note,
        explanation,
        modalityScore,
        row,
        rowMatch,
        rowFact,
        rowNote,
        rowItems,
        compactModalityScore,
        compactRow,
        explanationRequest,
        explanationResult,
        counts,
        pool,
    };
}

export const similaritySchemas = createSimilaritySchemas();
