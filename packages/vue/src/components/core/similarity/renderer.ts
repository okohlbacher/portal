import type { Explanation, MetricDescriptor, Row } from '@dnpm-dip/http-kit';
import type { Component, PropType } from 'vue';
import { defineComponent, h } from 'vue';
import type { z } from 'zod';
import DSimilarityGenericExplanation from './DSimilarityGenericExplanation.vue';

/** Wraps an add-on renderer, falling back to the generic view when schema rejects explanation.extra. */
export function defineSimilarityRenderer(schema : z.ZodType, component : Component) {
    return defineComponent({
        props: {
            explanation: { type: Object as PropType<Explanation>, required: true },
            descriptor: { type: Object as PropType<MetricDescriptor>, required: true },
            row: { type: Object as PropType<Row>, required: true },
            modality: { type: String as PropType<string | null>, default: null },
        },
        setup(props) {
            return () => {
                const valid = schema.safeParse(props.explanation.extra).success;

                return valid ? h(component, props) : h(DSimilarityGenericExplanation, { explanation: props.explanation });
            };
        },
    });
}
