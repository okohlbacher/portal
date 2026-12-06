<script setup lang="ts">
import { similarityFocus } from './utils';
import type { ParameterSpec } from '@dnpm-dip/http-kit';
import { VCIcon } from '@vuecs/icon';
import { jsonEqual as similarityJsonEqual } from '@dnpm-dip/kit';

const props = defineProps<{
    spec : ParameterSpec,
    value : unknown,
    disabled? : boolean
}>();

const emit = defineEmits<{ 'update:value' : [value : unknown] }>();
function keyboard(event : KeyboardEvent, index : number) {
    const delta = {
        ArrowUp: -1,
        ArrowLeft: -1,
        ArrowDown: 1,
        ArrowRight: 1,
    }[event.key];

    if (!delta || props.disabled) {
        return;
    }

    event.preventDefault();

    const options = props.spec.options ?? [];
    const next = (index + delta + options.length) % options.length;

    const option = options[next];

    if (!option) {
        return;
    }

    emit('update:value', option.value);

    const parent = (event.currentTarget as HTMLElement).parentElement;

    parent?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
}
</script>
<template>
    <fieldset
        :disabled="disabled"
        :title="spec.description ?? undefined"
    >
        <legend class="text-xs font-semibold">
            {{ spec.label }}
        </legend>
        <div
            class="flex flex-wrap gap-1"
            :role="spec.ordered ? 'radiogroup' : 'group'"
            :aria-label="spec.label"
        >
            <button
                v-for="(option, index) in spec.options"
                :key="index"
                type="button"
                class="rounded-full border border-border px-2 py-0.5 text-xs whitespace-nowrap"
                :class="[similarityFocus, { 'border-primary-500 bg-primary-500/10 font-semibold text-fg': similarityJsonEqual(value, option.value) }]"
                :role="spec.ordered ? 'radio' : undefined"
                :aria-checked="spec.ordered ? similarityJsonEqual(value, option.value) : undefined"
                :aria-pressed="!spec.ordered ? similarityJsonEqual(value, option.value) : undefined"
                @keydown="keyboard($event, index)"
                @click="emit('update:value', option.value)"
            >
                <VCIcon
                    v-if="similarityJsonEqual(value, option.value)"
                    name="fa6-solid:check"
                    aria-hidden="true"
                />
                {{ option.label }}
            </button>
        </div>
    </fieldset>
</template>
