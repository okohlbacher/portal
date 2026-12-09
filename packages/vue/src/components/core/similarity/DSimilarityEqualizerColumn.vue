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
function segmentGrow(segment : number) {
    const count = (props.spec.options?.length ?? 1) - 1;
    const weights = props.stepWeights;

    return weights ? ((weights[segment] ?? 0) - (weights[segment - 1] ?? 0)) / (weights[count] || 1) : 1 / count;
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

    // Clicking the current last segment lowers the weight by one step.
    set(index.value === value ? value - 1 : value);
}
</script>
<template>
    <div
        class="flex min-w-0 items-center gap-2"
        :data-parameter="spec.id"
    >
        <span
            v-if="!hideLabel"
            class="shrink-0 text-xs font-semibold"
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
            class="relative flex h-4 min-w-0 flex-1 cursor-pointer gap-0.5 rounded-sm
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
                class="relative h-full min-w-2 rounded-sm border"
                :class="[segment <= (hover ?? index) ? 'border-transparent bg-criterion' : 'border-fg-muted/60 bg-bg',
                         hover !== undefined ? 'opacity-50' : '']"
                :style="{ flex: `${segmentGrow(segment)} 1 0` }"
                @mouseenter="hover = segment"
            >
                <span
                    v-if="preset !== undefined && preset !== value && segment === Math.max(1, presetIndex)"
                    class="pointer-events-none absolute -top-1 -bottom-1 border-l-2 border-fg"
                    :class="presetIndex === 0 ? 'left-0' : 'right-0'"
                />
            </span>
        </div>
        <span class="w-14 shrink-0 truncate text-xs font-semibold">{{ spec.options?.[index]?.label }}</span>
    </div>
</template>
