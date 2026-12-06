<script setup lang="ts">
import type { MetricDescriptor } from '@dnpm-dip/http-kit';
import { computed, ref } from 'vue';
import { jsonEqual as similarityJsonEqual } from '@dnpm-dip/kit';
import { vertexOf } from './radar-geometry';
import { VCIcon } from '@vuecs/icon';
import { similarityIcon } from './icons';
import { weightMinimum } from './weight-minimum';

const props = defineProps<{
    descriptor : MetricDescriptor,
    parameters : Record<string, unknown>,
    preset? : Record<string, unknown>
}>();
const focusedAxis = ref<number>();
function focusVertex(event : FocusEvent, index : number) {
    focusedAxis.value = (event.target as Element).matches(':focus-visible') ? index : undefined;
}
const emit = defineEmits<{ 'update:parameter' : [id : string, value : unknown] }>();
const axes = computed(() => props.descriptor.modalities.map((m, i) => ({
    ...m,
    i,
    spec: props.descriptor.parameters.find((p) => p.kind === 'WEIGHT_STEP' && p.modality === m.id && p.visibility === 'USER')!,
})).filter((axis) => axis.spec));
const visible = computed(() => props.descriptor.aggregation.kind === 'WEIGHTED_SUM' && axes.value.length >= 3);
const maxStep = computed(() => (axes.value[0]?.spec.options?.length ?? 1) - 1);
function disabled(index : number) {
    const condition = axes.value[index]?.spec.enabledWhen;

    return !!condition && similarityJsonEqual(props.parameters[condition.parameter], condition.notEquals);
}
function minimum(index : number) {
    const { spec } = axes.value[index]!;

    return Math.max(0, spec.options?.findIndex((o) => similarityJsonEqual(o.value, weightMinimum(props.descriptor, props.parameters, spec))) ?? 0);
}
function step(index : number, values : Record<string, unknown>) {
    return Math.max(0, axes.value[index]!.spec.options?.findIndex((o) => similarityJsonEqual(o.value, values[axes.value[index]!.spec.id])) ?? 0);
}
function radius(level : number) {
    const weights = props.descriptor.aggregation.stepWeights;
    const max = weights?.[maxStep.value] ?? maxStep.value;

    return 10 + (max ? 60 * (weights?.[level] ?? level) / max : 0);
}
function point(level : number, index : number) {
    return vertexOf(1, 1, index, axes.value.length, radius(level));
}
function vertex(index : number, values : Record<string, unknown>) {
    return point(step(index, values), index);
}
function valueText(index : number) {
    const axis = axes.value[index]!;
    const current = axis.spec.options?.[step(index, props.parameters)]?.label ?? '';

    return `${current}${props.preset && step(index, props.parameters) !== step(index, props.preset) ? ` (Vorgabe: ${axis.spec.options?.[step(index, props.preset)]?.label ?? ''})` : ''}`;
}
function polygon(values : Record<string, unknown>) {
    return axes.value.map((_, i) => {
        const p = vertex(i, values);

        return `${p.x},${p.y}`;
    }).join(' ');
}
function ringPoints(ring : number) {
    return axes.value.map((_, index) => {
        const position = point(ring, index);

        return `${position.x},${position.y}`;
    }).join(' ');
}
const customised = computed(() =>
    props.preset && axes.value.some((a) =>
        !similarityJsonEqual(props.parameters[a.spec.id], props.preset![a.spec.id])));
function pointer(event : PointerEvent) {
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();

    if (!rect.width || !rect.height) {
        return;
    }

    const x = ((event.clientX - rect.left) / rect.width) * 220 - 110;
    const y = ((event.clientY - rect.top) / rect.height) * 220 - 110;
    const angle = (Math.atan2(y, x) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
    const index = Math.round((angle * axes.value.length) / (2 * Math.PI)) % axes.value.length;
    const axis = axes.value[index];

    if (!axis || disabled(index)) {
        return;
    }

    const { spec } = axis;
    const axisAngle = -Math.PI / 2 + 2 * Math.PI * index / axes.value.length;
    const distance = x * Math.cos(axisAngle) + y * Math.sin(axisAngle);
    const nearest = (spec.options ?? []).reduce((best, _, level) =>
        Math.abs(radius(level) - distance) < Math.abs(radius(best) - distance) ? level : best, 0);
    const next = Math.max(minimum(index), nearest);

    if (spec.options?.[next] && spec.options[next].value !== props.parameters[spec.id]) {
        emit('update:parameter', spec.id, spec.options[next].value);
    }

    if (event.type === 'pointerdown') {
        svg.setPointerCapture?.(event.pointerId);
    }
}
function key(event : KeyboardEvent, index : number) {
    const delta = {
        ArrowUp: 1,
        ArrowRight: 1,
        ArrowDown: -1,
        ArrowLeft: -1,
    }[event.key];

    if (!delta && event.key !== 'Home' && event.key !== 'End') {
        return;
    }

    event.preventDefault();

    const axis = axes.value[index];

    if (!axis || disabled(index)) {
        return;
    }

    let next = step(index, props.parameters) + (delta ?? 0);

    if (event.key === 'Home') {
        next = 0;
    } else if (event.key === 'End') {
        next = (axis.spec.options?.length ?? 1) - 1;
    }

    const option = axis.spec.options?.[Math.max(minimum(index), Math.min((axis.spec.options?.length ?? 1) - 1, next))];

    if (option && option.value !== props.parameters[axis.spec.id]) {
        emit('update:parameter', axis.spec.id, option.value);
    }
}
</script>
<template>
    <div
        v-if="visible"
        class="text-xs"
    >
        <svg
            viewBox="-110 -110 220 220"
            class="mx-auto size-40 touch-none"
            role="group"
            aria-label="Gewichte ändern"
            @pointerdown="pointer"
            @pointermove="$event.buttons && pointer($event)"
        >
            <polygon
                v-for="ring in maxStep + 1"
                :key="ring"
                :points="ringPoints(ring - 1)"
                fill="none"
                :class="ring === maxStep + 1 ? 'stroke-fg-muted' : 'stroke-border'"
            />
            <polygon
                v-if="customised && preset"
                :points="polygon(preset)"
                fill="none"
                class="stroke-fg-muted"
                stroke-dasharray="4 3"
                data-preset
            />
            <polygon
                :points="polygon(parameters)"
                class="fill-primary-400/15 stroke-primary-400 dark:fill-primary-500/15 dark:stroke-primary-500"
                stroke-width="1.5"
            />
            <g
                v-for="(axis, index) in axes"
                :key="axis.id"
            >
                <line
                    :x1="vertexOf(1, 1, index, axes.length, 10).x"
                    :y1="vertexOf(1, 1, index, axes.length, 10).y"
                    :x2="vertexOf(1, 1, index, axes.length, 70).x"
                    :y2="vertexOf(1, 1, index, axes.length, 70).y"
                    class="stroke-border"
                />
                <circle
                    class="fill-primary-400 stroke-primary-400 dark:fill-primary-500 dark:stroke-primary-500"
                    :class="{ 'fill-bg dark:fill-bg': step(index, parameters) === 0 }"
                    :cx="vertex(index, parameters).x"
                    :cy="vertex(index, parameters).y"
                    r="6"
                />
                <circle
                    class="fill-transparent outline-none!"
                    :cx="vertex(index, parameters).x"
                    :cy="vertex(index, parameters).y"
                    r="17"
                    :tabindex="disabled(index) ? -1 : 0"
                    :aria-disabled="disabled(index)"
                    role="slider"
                    :aria-label="axis.label"
                    :aria-valuemin="minimum(index)"
                    :aria-valuemax="(axis.spec.options?.length ?? 1) - 1"
                    :aria-valuenow="step(index, parameters)"
                    :aria-valuetext="valueText(index)"
                    @focus="focusVertex($event, index)"
                    @blur="focusedAxis = undefined"
                    @keydown="key($event, index)"
                />
                <circle
                    v-if="focusedAxis === index"
                    :cx="vertex(index, parameters).x"
                    :cy="vertex(index, parameters).y"
                    r="17"
                    fill="none"
                    class="stroke-primary-500 pointer-events-none"
                    stroke-width="2"
                    role="presentation"
                    aria-hidden="true"
                />
                <g><title>{{ axis.label }}</title><foreignObject
                    :x="vertexOf(1, 1, index, axes.length, 92).x - 10"
                    :y="vertexOf(1, 1, index, axes.length, 92).y - 10"
                    width="20"
                    height="20"
                    class="text-sm text-fg-muted"
                >
                    <VCIcon
                        :name="similarityIcon(axis.icon)"
                        aria-hidden="true"
                    />
                </foreignObject></g>
            </g>
        </svg>
        <p
            v-if="customised"
            class="text-center text-xs text-fg-muted"
        >
            gestrichelt: Vorgabe
        </p>
    </div>
</template>
