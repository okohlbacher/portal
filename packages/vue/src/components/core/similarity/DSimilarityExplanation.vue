<script setup lang="ts">
import type { Explanation, MetricDescriptor, Row } from '@dnpm-dip/http-kit';
import { computed } from 'vue';
import { injectSimilarityRegistry } from './registry';
import DSimilarityGenericExplanation from './DSimilarityGenericExplanation.vue';

const props = defineProps<{
    explanation : Explanation,
    descriptor : MetricDescriptor,
    row : Row,
    modality? : string | null,
    variant? : 'full' | 'compare',
    /** Name of the criterion, for row headers in the comparison table. */
    label? : string,
}>();
const registry = injectSimilarityRegistry();
const renderer = computed(() => registry.renderers.find(props.descriptor.id, props.descriptor.version, props.modality ?? null));
</script>
<template>
    <div
        v-if="renderer && variant === 'compare'"
        role="row"
        class="col-span-full"
    >
        <div
            role="cell"
            aria-colspan="4"
        >
            <component
                :is="renderer"
                :explanation="explanation"
                :descriptor="descriptor"
                :row="row"
                :modality="modality ?? null"
                :variant="variant"
            />
        </div>
    </div>
    <component
        :is="renderer"
        v-else-if="renderer"
        :explanation="explanation"
        :descriptor="descriptor"
        :row="row"
        :modality="modality ?? null"
        :variant="variant"
    />
    <DSimilarityGenericExplanation
        v-else
        :explanation="explanation"
        :variant="variant"
        :label="label"
    />
</template>
