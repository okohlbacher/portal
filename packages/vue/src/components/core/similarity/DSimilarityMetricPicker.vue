<script setup lang="ts">
import { VCFormGroup, VCFormSelect } from '@vuecs/forms';
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import type { MetricDescriptor } from '@dnpm-dip/http-kit';

defineProps<{ metrics : MetricDescriptor[], value : string }>();

const emit = defineEmits<{ 'update:value' : [id : string] }>();
</script>
<template>
    <VCFormGroup
        v-if="metrics.length > 1"
        label-content="Metrik"
        :theme-class="{ label: 'text-xs font-semibold' }"
        class="flex flex-col gap-1 text-xs font-semibold"
    >
        <VCFormSelect
            :theme-class="{ trigger: extend(similarityFocus), item: extend(similarityFocus) }"
            aria-label="Metrik"
            :model-value="value"
            :options="metrics.map(metric => ({ value: metric.id, label: metric.label }))"
            @update:model-value="emit('update:value', String($event))"
        />
        <span
            class="line-clamp-2 text-xs font-normal text-fg-muted"
            :title="metrics.find(m => m.id === value)?.description ?? undefined"
        >{{ metrics.find(m => m.id === value)?.description }}</span>
    </VCFormGroup>
</template>
