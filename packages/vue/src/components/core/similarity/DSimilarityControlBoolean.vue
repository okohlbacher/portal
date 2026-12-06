<script setup lang="ts">
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import { VCFormCheckbox } from '@vuecs/forms';
import type { ParameterSpec } from '@dnpm-dip/http-kit';

defineProps<{
    spec : ParameterSpec,
    value : unknown,
    disabled? : boolean
}>();

const emit = defineEmits<{ 'update:value' : [value : boolean] }>();
</script>
<template>
    <VCFormCheckbox
        :theme-class="{ root: extend(similarityFocus) }"
        :model-value="value === true"
        :disabled="disabled"
        :label-content="spec.label"
        :title="spec.description ?? undefined"
        @update:model-value="emit('update:value', $event === true)"
    />
</template>
