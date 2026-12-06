<script setup lang="ts">
import { similarityFocus } from './utils';
import type { ParameterSpec } from '@dnpm-dip/http-kit';
import { computed, ref } from 'vue';

const props = defineProps<{
    spec : ParameterSpec,
    value : unknown,
    disabled? : boolean,
    hideLabel? : boolean,
    minimum? : unknown,
    stepWeights? : number[],
    preset? : unknown
}>();
const emit = defineEmits<{ 'update:value' : [value : unknown] }>();
const index = computed(() => Math.max(0, props.spec.options?.findIndex((o) => o.value === props.value) ?? 0));
const minimumIndex = computed(() => Math.max(0, props.spec.options?.findIndex((o) => o.value === props.minimum) ?? 0));
const presetIndex = computed(() => Math.max(0, props.spec.options?.findIndex((o) => o.value === props.preset) ?? 0));
const hover = ref<number>();
const presetText = computed(() => `Vorgabe: ${props.spec.options?.find((o) => o.value === props.preset)?.label ?? '–'}`);
function segmentHeight(segment : number) {
    const count = (props.spec.options?.length ?? 1) - 1;
    const weights = props.stepWeights;
    const fraction = weights ? ((weights[segment] ?? 0) - (weights[segment - 1] ?? 0)) / (weights[count] || 1) : 1 / count;

    return `max(0.5rem, calc((4.5rem - ${Math.max(0, count - 1) * 4}px) * ${fraction}))`;
}
function set(i : number) {
    const options = props.spec.options ?? [];
    const option = options[Math.max(minimumIndex.value, Math.min(options.length - 1, i))];

    if (!props.disabled && option && option.value !== props.value) {
        emit('update:value', option.value);
    }
}
function key(event : KeyboardEvent) {
    const delta = {
        ArrowUp: 1,
        ArrowRight: 1,
        ArrowDown: -1,
        ArrowLeft: -1,
    }[event.key];

    if (delta) {
        event.preventDefault();
        set(index.value + delta);
    }

    if (event.key === 'Home') {
        event.preventDefault();
        set(0);
    }

    if (!(event.key === 'End')) {
        return;
    }

    event.preventDefault();
    set((props.spec.options?.length ?? 1) - 1);
}
function pointer(event : MouseEvent) {
    const segment = (event.target as HTMLElement).closest<HTMLElement>('[data-segment]');

    if (!segment) {
        return;
    }

    const value = Number(segment.dataset.segment);

    // Clicking the current top segment lowers the weight by one step.
    set(index.value === value ? value - 1 : value);
}
</script>
<template>
    <div
        class="flex flex-col gap-2"
        :data-parameter="spec.id"
    >
        <span
            v-if="!hideLabel"
            class="row-start-1 text-xs font-semibold"
        >{{ spec.label }}</span>
        <div
            role="slider"
            :class="similarityFocus"
            :tabindex="disabled ? -1 : 0"
            :aria-label="spec.label"
            :aria-valuemin="minimumIndex"
            :aria-valuemax="(spec.options?.length ?? 1) - 1"
            :aria-valuenow="index"
            :aria-valuetext="`${spec.options?.[index]?.label ?? ''}${preset !== undefined && preset !== value ? ` (${presetText})` : ''}`"
            :title="`${spec.options?.[index]?.label ?? ''}${preset !== undefined && preset !== value ? ` (${presetText})` : ''}`"
            :aria-disabled="disabled"
            class="relative mx-auto flex h-18 w-14 cursor-pointer flex-col-reverse gap-1
                   focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            @keydown="key"
            @click="pointer"
            @mouseleave="hover = undefined"
        >
            <span
                v-for="segment in (spec.options?.length ?? 1) - 1"
                :key="segment"
                aria-hidden="true"
                :data-segment="segment"
                class="relative min-h-2 w-full rounded-md border"
                :class="[segment <= (hover ?? index) ? 'border-transparent bg-primary-400 dark:bg-primary-500' : 'border-fg-muted bg-bg',
                         hover !== undefined ? 'opacity-40' : '']"
                :style="{ height: segmentHeight(segment) }"
                @mouseenter="hover = segment"
            >
                <span
                    v-if="preset !== undefined && preset !== value && segment === Math.max(1, presetIndex)"
                    class="pointer-events-none absolute -left-1 right-0 border-t-2 border-fg"
                    :class="presetIndex === 0 ? 'bottom-0' : 'top-0'"
                />
            </span>
        </div>
        <span class="text-center text-xs font-semibold">{{ spec.options?.[index]?.label }}</span>
    </div>
</template>
