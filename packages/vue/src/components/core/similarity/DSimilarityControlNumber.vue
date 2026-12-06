<script setup lang="ts">
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import { nextTick, ref, watch } from 'vue';
import { VCFormInput } from '@vuecs/forms';
import type { ParameterSpec } from '@dnpm-dip/http-kit';

const props = defineProps<{
    spec : ParameterSpec,
    value : unknown,
    disabled? : boolean
}>();

const inputValue = ref(String(props.value ?? ''));

watch(() => props.value, (value) => {
    inputValue.value = String(value ?? '');
});

const emit = defineEmits<{ 'update:value' : [value : number] }>();
async function change(event : Event, spec : ParameterSpec) {
    const input = event.target as HTMLInputElement;

    await nextTick();

    if (props.disabled || input.value === '' || (!input.validity.valid && !input.validity.rangeUnderflow && !input.validity.rangeOverflow)) {
        inputValue.value = String(props.value);
        input.value = inputValue.value;

        return;
    }

    const value = Math.max(spec.min ?? -Infinity, Math.min(spec.max ?? Infinity, Number(input.value)));

    inputValue.value = String(value);
    input.value = inputValue.value;
    emit('update:value', value);
}
</script>
<template>
    <label
        class="flex flex-col gap-1 text-xs font-semibold"
        :title="spec.description ?? undefined"
    >
        {{ spec.label }} {{ spec.unit ?? '' }}
        <VCFormInput
            v-model="inputValue"
            :theme-class="{ root: extend(similarityFocus) }"
            type="number"
            :disabled="disabled"
            :min="spec.min ?? undefined"
            :max="spec.max ?? undefined"
            :step="spec.step ?? (spec.kind === 'INTEGER' ? 1 : 'any')"
            @change="change($event, spec)"
        />
    </label>
</template>
