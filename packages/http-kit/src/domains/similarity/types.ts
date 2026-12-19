import type { z } from 'zod';
import type * as schemas from './schemas';

export type Coded = z.infer<typeof schemas.similaritySchemas.coded>;
export type Limits = z.infer<typeof schemas.similaritySchemas.limits>;
export type ParameterOption = z.infer<typeof schemas.similaritySchemas.parameterOption>;
export type EnabledWhen = z.infer<typeof schemas.similaritySchemas.enabledWhen>;
export type ParameterSpec = z.infer<typeof schemas.similaritySchemas.parameterSpec>;
export type Constraint = z.infer<typeof schemas.similaritySchemas.constraint>;
export type Modality = z.infer<typeof schemas.similaritySchemas.modality>;
export type ModalityScale = z.infer<typeof schemas.similaritySchemas.modalityScale>;
export type Preset = z.infer<typeof schemas.similaritySchemas.preset>;
export type Label = z.infer<typeof schemas.similaritySchemas.label>;
export type Aggregation = z.infer<typeof schemas.similaritySchemas.aggregation>;
export type FeatureStateSpec = z.infer<typeof schemas.similaritySchemas.featureStateSpec>;
export type MetricDescriptor = z.infer<typeof schemas.similaritySchemas.metricDescriptor>;
export type EffectiveProfile = z.infer<typeof schemas.similaritySchemas.effectiveProfile>;
export type QueryFeature = z.infer<typeof schemas.similaritySchemas.queryFeature>;
export type Warning = z.infer<typeof schemas.similaritySchemas.warning>;
export type FeatureRef = z.infer<typeof schemas.similaritySchemas.featureRef>;
export type Relation = z.infer<typeof schemas.similaritySchemas.relation>;
export type Match = z.infer<typeof schemas.similaritySchemas.match>;
export type Fact = z.infer<typeof schemas.similaritySchemas.fact>;
export type Note = z.infer<typeof schemas.similaritySchemas.note>;
export type Explanation = z.infer<typeof schemas.similaritySchemas.explanation>;
export type ModalityScore = z.infer<typeof schemas.similaritySchemas.modalityScore>;
export type Counts = z.infer<typeof schemas.similaritySchemas.counts>;
export type SearchRequest = z.infer<typeof schemas.similaritySchemas.searchRequest>;
export type SimilarityConfig = z.infer<typeof schemas.similaritySchemas.config>;
export type UseCase = z.infer<typeof schemas.useCaseSchema>;
export type SortMode = z.infer<typeof schemas.sortModeSchema>;
export type FeatureState = z.infer<typeof schemas.featureStateSchema>;
export type Resources = z.infer<typeof schemas.resourcesSchema>;
export type Row<TSummary = Record<string, unknown>> = Omit<z.infer<typeof schemas.similaritySchemas.row>, 'summary'> & { summary : TSummary };
export type Pool<TSummary = Record<string, unknown>> = Omit<z.infer<typeof schemas.similaritySchemas.pool>, 'entries'> & { entries : CompactRow<TSummary>[] };
export type IndexPatientView<TSummary = Record<string, unknown>> = Omit<z.infer<typeof schemas.similaritySchemas.indexPatientView>, 'patient'> & { patient : TSummary };
export type SearchResult<TSummary = Record<string, unknown>, TOverview = Record<string, unknown>> = Omit<z.infer<typeof schemas.similaritySchemas.searchResult>, 'results' | 'pool' | 'overview'> & {
    results : CompactRow<TSummary>[],
    pool : Pool<TSummary> | null,
    overview : TOverview | null
};

export interface ISimilarityAPI {
    getConfig() : Promise<SimilarityConfig>;
    getIndexPatient(patientId: string, metric?: string) : Promise<IndexPatientView>;
    search(request: SearchRequest) : Promise<SearchResult>;
    explain(request: ExplanationRequest) : Promise<ExplanationResult>;
}

export type ParameterKind = z.infer<typeof schemas.parameterKindSchema>;
export type AggregationKind = z.infer<typeof schemas.aggregationKindSchema>;
export type Visibility = z.infer<typeof schemas.visibilitySchema>;
export type ConstraintKind = z.infer<typeof schemas.constraintKindSchema>;
export type ScaleKind = z.infer<typeof schemas.scaleKindSchema>;
export type LabelTone = z.infer<typeof schemas.labelToneSchema>;
export type RelationTone = z.infer<typeof schemas.relationToneSchema>;
export type NoteTone = z.infer<typeof schemas.noteToneSchema>;
export type RowMatch = z.infer<typeof schemas.similaritySchemas.rowMatch>;
export type RowFact = z.infer<typeof schemas.similaritySchemas.rowFact>;
export type RowNote = z.infer<typeof schemas.similaritySchemas.rowNote>;
export type RowItems = z.infer<typeof schemas.similaritySchemas.rowItems>;
export type CompactModalityScore = z.infer<typeof schemas.similaritySchemas.compactModalityScore>;
export type ExplanationRequest = z.infer<typeof schemas.similaritySchemas.explanationRequest>;
export type CompactRow<TSummary = Record<string, unknown>> = Omit<z.infer<typeof schemas.similaritySchemas.compactRow>, 'summary'> & { summary : TSummary };
export type ExplanationResult<TSummary = Record<string, unknown>> = Omit<z.infer<typeof schemas.similaritySchemas.explanationResult>, 'row'> & { row : Row<TSummary> };
