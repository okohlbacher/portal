<script setup lang="ts">
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import type { MetricDescriptor, ParameterSpec } from '@dnpm-dip/http-kit';
import { jsonEqual as similarityJsonEqual } from '@dnpm-dip/kit';
import {
    computed,
    defineComponent,
    h,
    ref,
    useId,
} from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { injectSimilarityRegistry } from './registry';
import { similarityIcon } from './icons';
import { weightMinimum } from './weight-minimum';

const props = defineProps<{
    descriptor : MetricDescriptor,
    parameters : Record<string, unknown>,
    preset? : Record<string, unknown>,
    filters? : ParameterSpec[],
    queryAssessable? : Record<string, boolean>
}>();
const prefix = useId();
const opened = ref<Record<string, boolean>>({ filters: true, rest: true });
const emit = defineEmits<{ 'update:parameter' : [id : string, value : unknown] }>();
const registry = injectSimilarityRegistry();
const towers = computed(() => props.descriptor.aggregation.kind !== 'WEIGHTED_SUM' ? [] : props.descriptor.modalities.map((m) => ({
    ...m,
    weight: props.descriptor.parameters.find((p) => p.modality === m.id && p.kind === 'WEIGHT_STEP' && p.visibility === 'USER'),
})).filter((m) => m.weight));
const rest = computed(() => [
    ...props.descriptor.parameters.filter((p) =>
        p.visibility !== 'HIDDEN' && (p.kind === 'STRING_LIST' || (p.visibility === 'USER' && towers.value.every((m) =>
            !(m.id === p.modality))))),

]);
const advanced = computed(() => props.descriptor.parameters.filter((p) => p.visibility === 'ADVANCED' && p.kind !== 'STRING_LIST'));
function update(spec : ParameterSpec, value : unknown) {
    emit('update:parameter', spec.id, value);
}
function modalityControls(id : string) {
    return props.descriptor.parameters.filter((p) => p.modality === id && p.kind !== 'WEIGHT_STEP' && p.kind !== 'STRING_LIST' && p.visibility === 'USER');
}
const rules = computed(() => towers.value.flatMap((m) => modalityControls(m.id)));
const changedRules = computed(() => rules.value.filter((p) => !similarityJsonEqual(props.parameters[p.id], props.preset?.[p.id])).length);
function share(id : string) {
    const weights = props.descriptor.aggregation.stepWeights;

    if (props.descriptor.aggregation.kind !== 'WEIGHTED_SUM' || !weights) {
        return '';
    }

    const total = towers.value.reduce((sum, m) => sum + (weights[Number(props.parameters[m.weight!.id])] ?? 0), 0);
    const weight = weights[Number(props.parameters[id])] ?? 0;

    return weight && total ? `${Math.round(weight / total * 100)} %` : '–';
}
function disabled(spec : ParameterSpec) {
    return !!spec.enabledWhen && similarityJsonEqual(props.parameters[spec.enabledWhen.parameter], spec.enabledWhen.notEquals);
}
const ParameterControl = defineComponent({
    props: { spec: { type: Object as () => ParameterSpec, required: true } },
    setup(control) {
        return () => h('div', [
            h(registry.controls.get(control.spec.kind), {
                spec: control.spec,
                value: props.parameters[control.spec.id],
                disabled: disabled(control.spec),
                'onUpdate:value': (value : unknown) => update(control.spec, value),
            }),
            control.spec.description ? h('p', { class: 'text-xs text-fg-muted' }, control.spec.description) : null,
        ]);
    },
});
</script>
<template>
    <section
        v-if="towers.length || rest.length || advanced.length || rules.length || filters?.some(f => f.visibility !== 'HIDDEN')"
        class="grid gap-x-6 gap-y-3 text-xs"
        :class="{ 'lg:grid-cols-2': towers.length }"
    >
        <p
            v-if="!towers.length && descriptor.modalities.some(m => queryAssessable?.[m.id] === false)"
            class="text-xs text-fg-muted"
        >
            Keine vergleichbaren Angaben beim Indexpatienten: {{ descriptor.modalities.filter(m => queryAssessable?.[m.id] === false)
                .map(m => m.label).join(', ') }}
        </p>
        <section
            v-if="filters?.some((f) => f.visibility !== 'HIDDEN')"
            class="min-w-0"
            :class="{ 'lg:col-start-2': towers.length }"
        >
            <div class="flex items-center gap-2">
                <h3 class="section-label mb-0">
                    Fallauswahl
                </h3>
                <VCButton
                    :theme-class="{ root: extend(similarityFocus) }"
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    type="button"
                    class="ms-auto text-xs"
                    :aria-label="'Fallauswahl'"
                    :aria-expanded="!!opened.filters"
                    :aria-controls="`${prefix}-filters`"
                    @click="opened.filters = !opened.filters"
                >
                    <VCIcon
                        :name="opened.filters ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                        aria-hidden="true"
                    />
                </VCButton>
            </div>
            <div
                v-show="opened.filters"
                :id="`${prefix}-filters`"
            >
                <div
                    v-for="spec in filters?.filter((f) => f.visibility !== 'HIDDEN')"
                    :key="spec.id"
                    class="py-1"
                >
                    <ParameterControl :spec="spec" />
                </div>
            </div>
        </section>
        <section
            v-if="towers.length"
            class="order-first min-w-0 lg:col-start-1 lg:row-span-4 lg:row-start-1"
        >
            <h3
                v-if="towers.length"
                class="section-label"
            >
                Gewichtung
            </h3>
            <p
                v-if="towers.length"
                class="text-xs text-fg-muted"
            >
                bestimmt die Reihenfolge der Liste
            </p>
            <div
                class="mt-1 grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5
                       sm:grid-cols-[minmax(0,9rem)_minmax(0,20rem)_2.5rem]"
            >
                <div
                    v-for="modality in towers"
                    :key="modality.id"
                    class="col-span-2 grid grid-cols-subgrid items-center sm:col-span-3"
                >
                    <span
                        class="flex min-w-0 items-center gap-1.5 text-xs font-semibold hyphens-none"
                        lang="de"
                        :title="modality.label"
                    ><VCIcon
                        class="shrink-0 text-criterion"
                        :name="similarityIcon(modality.icon)"
                    /><span class="truncate">{{ modality.label }}</span></span>
                    <component
                        :is="registry.controls.get(modality.weight!.kind)"
                        :spec="modality.weight"
                        :value="parameters[modality.weight!.id]"
                        :disabled="disabled(modality.weight!)"
                        :hide-label="true"
                        :step-weights="descriptor.aggregation.stepWeights ?? undefined"
                        :preset="preset?.[modality.weight!.id]"
                        :minimum="weightMinimum(descriptor, parameters, modality.weight!)"
                        @update:value="update(modality.weight!, $event)"
                    />
                    <span class="hidden text-right text-xs tabular-nums text-fg-muted sm:inline">{{ share(modality.weight!.id) }}</span>
                </div>
            </div>
            <p
                v-if="descriptor.modalities.some(m => queryAssessable?.[m.id] === false)"
                class="text-xs text-fg-muted"
            >
                Keine vergleichbaren Angaben beim Indexpatienten: {{ descriptor.modalities.filter(m => queryAssessable?.[m.id] === false)
                    .map(m => m.label).join(', ') }}
            </p>
            <p
                v-if="towers.length"
                class="text-xs text-fg-muted"
            >
                Klicken oder Pfeiltasten <VCIcon name="fa6-solid:arrow-left" /><VCIcon name="fa6-solid:arrow-right" />: Gewicht ändern
            </p>
        </section>
        <section
            v-if="rules.length"
            class="min-w-0"
            :class="{ 'lg:col-start-2': towers.length }"
        >
            <div class="flex items-center gap-2">
                <h3 class="section-label mb-0">
                    Vergleichsregeln
                </h3><span class="text-xs text-fg-muted">{{ changedRules ? `${changedRules} geändert` : 'wie Vorgabe' }}</span>
                <VCButton
                    :theme-class="{ root: extend(similarityFocus) }"
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    type="button"
                    class="ms-auto text-xs"
                    :aria-label="'Vergleichsregeln'"
                    :aria-expanded="!!opened.rules"
                    :aria-controls="`${prefix}-rules`"
                    @click="opened.rules = !opened.rules"
                >
                    <VCIcon
                        :name="opened.rules ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                        aria-hidden="true"
                    />
                </VCButton>
            </div>
            <div
                v-show="opened.rules"
                :id="`${prefix}-rules`"
            >
                <section
                    v-for="modality in towers.filter((m) => modalityControls(m.id).length)"
                    :key="modality.id"
                    class="py-2"
                >
                    <span class="text-xs font-semibold">
                        <VCIcon
                            class="text-criterion"
                            :name="similarityIcon(modality.icon)"
                        /> {{ modality.label }}
                    </span>
                    <div class="flex flex-wrap gap-3">
                        <div
                            v-for="spec in modalityControls(modality.id)"
                            :key="spec.id"
                        >
                            <ParameterControl :spec="spec" />
                        </div>
                    </div>
                </section>
            </div>
        </section>
        <section
            v-if="rest.length"
            class="min-w-0"
            :class="{ 'lg:col-start-2': towers.length }"
        >
            <div class="flex items-center gap-2">
                <h3 class="section-label mb-0">
                    Weitere Einstellungen
                </h3>
                <VCButton
                    :theme-class="{ root: extend(similarityFocus) }"
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    type="button"
                    class="ms-auto text-xs"
                    :aria-label="'Weitere Einstellungen'"
                    :aria-expanded="!!opened.rest"
                    :aria-controls="`${prefix}-rest`"
                    @click="opened.rest = !opened.rest"
                >
                    <VCIcon
                        :name="opened.rest ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                        aria-hidden="true"
                    />
                </VCButton>
            </div>
            <div
                v-show="opened.rest"
                :id="`${prefix}-rest`"
            >
                <div class="flex flex-wrap gap-4 py-3">
                    <div
                        v-for="spec in rest"
                        :key="spec.id"
                    >
                        <ParameterControl :spec="spec" />
                    </div>
                </div>
            </div>
        </section>
        <section
            v-if="advanced.length"
            class="min-w-0"
            :class="{ 'lg:col-start-2': towers.length }"
        >
            <div class="flex items-center gap-2">
                <h3 class="section-label mb-0">
                    Erweitert
                </h3>
                <VCButton
                    :theme-class="{ root: extend(similarityFocus) }"
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    type="button"
                    class="ms-auto text-xs"
                    :aria-label="'Erweitert'"
                    :aria-expanded="!!opened.advanced"
                    :aria-controls="`${prefix}-advanced`"
                    @click="opened.advanced = !opened.advanced"
                >
                    <VCIcon
                        :name="opened.advanced ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                        aria-hidden="true"
                    />
                </VCButton>
            </div>
            <div
                v-show="opened.advanced"
                :id="`${prefix}-advanced`"
            >
                <div class="flex flex-wrap gap-4 py-3">
                    <div
                        v-for="spec in advanced"
                        :key="spec.id"
                    >
                        <ParameterControl :spec="spec" />
                    </div>
                </div>
            </div>
        </section>
    </section>
</template>
