import type { IAggregatorRegistry as AggregatorRegistry } from '@dnpm-dip/kit';
import type { CompactRow, Counts } from '@dnpm-dip/http-kit';
import type { Component } from 'vue';

/** Identifies a metric renderer, with '*' accepted for version or modality. */
export type SimilarityRendererKey = {
    metricId : string,
    version : string,
    modality : string
};
/** Holds add-on aggregators, parameter controls and explanation renderers; duplicate registrations throw. */
export type SimilarityRegistry = {
    aggregators : AggregatorRegistry,
    controls : { register(kind : string, component : Component) : void, get(kind : string) : Component },
    renderers : {
        register(key : SimilarityRendererKey, component : Component) : void,
        find(metricId : string, version : string, modality : string | null) : Component | undefined
    }
};

export type SimilarityVariant = 'compact' | 'full' | 'compare' | 'criterion';
export type SimilarityPatientScope = {
    summary : unknown, 
    variant : SimilarityVariant, 
    modality? : string, 
    matched? : string[] 
};
export type SimilarityRowScope = {
    row : CompactRow, 
    variant : SimilarityVariant, 
    modality? : string, 
    matched? : string[] 
};
export type SimilarityOverviewScope = {
    overview : unknown,
    counts : Counts,
    hitLabel? : string,
    variant : Exclude<SimilarityVariant, 'compare' | 'criterion'>
};
export type SimilarityWorkspaceSlots = {
    summary? : (scope : SimilarityPatientScope) => unknown,
    comparison? : (scope : { summary : unknown, candidate : unknown }) => unknown,
    overview? : (scope : SimilarityOverviewScope) => unknown
};
