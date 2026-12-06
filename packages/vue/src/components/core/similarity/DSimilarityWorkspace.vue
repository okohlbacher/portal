<script setup lang="ts">
import { VCButton } from '@vuecs/button';
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import { VCAlert, VCAlertTitle, VCEmptyState } from '@vuecs/elements';
import { VCPlaceholder } from '@vuecs/placeholder';
import { VCIcon } from '@vuecs/icon';
import type { ISimilarityAPI, UseCase } from '@dnpm-dip/http-kit';
import {
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    useId,
    watch,
    watchEffect,
} from 'vue';
import { effectiveProfile, jsonEqual as similarityJsonEqual } from '@dnpm-dip/kit';
import { useSimilarityWorkspaceStore } from '../../../stores/similarity-workspace';
import DSimilarityMetricPicker from './DSimilarityMetricPicker.vue';
import DSimilarityIndexStrip from './DSimilarityIndexStrip.vue';
import DSimilarityPresetPicker from './DSimilarityPresetPicker.vue';
import DSimilarityParameterPanel from './DSimilarityParameterPanel.vue';
import DSimilarityStatusBar from './DSimilarityStatusBar.vue';
import DSimilarityResultList from './DSimilarityResultList.vue';
import DSimilarityCompare from './DSimilarityCompare.vue';
import DSimilaritySkeletonRows from './DSimilaritySkeletonRows.vue';
import type { SimilarityWorkspaceSlots } from './types';
import { VCFormGroup, VCFormInput, VCFormSelect } from '@vuecs/forms';

defineSlots<SimilarityWorkspaceSlots>();

const props = defineProps<{
    api : ISimilarityAPI,
    useCase : UseCase | Lowercase<UseCase>,
    patientId : string,
}>();
const store = useSimilarityWorkspaceStore();
const prefix = useId();
const results = ref<InstanceType<typeof DSimilarityResultList>>();
const statusBar = ref<InstanceType<typeof DSimilarityStatusBar>>();
const wide = ref(false);
const detailsOpen = ref(false);
const profileOpen = ref(false);
const legendExpanded = ref(false);
const displayOpen = ref(false);
const warningsExpanded = ref(false);
const warningList = ref<HTMLElement>();
const warningsOverflow = ref(false);
const replacementNotice = computed(() => store.status !== 'error' &&
    store.message.startsWith('Ihre Festlegungen zu Merkmalen wurden durch die Vorgabe „') ? store.message : '');
let warningObserver : ResizeObserver | undefined;

watchEffect(() => {
    warningObserver?.disconnect();

    if (!warningList.value || typeof ResizeObserver === 'undefined') {
        return;
    }

    warningObserver = new ResizeObserver(measureWarnings);
    warningObserver.observe(warningList.value);
});

function measureWarnings() {
    if (!warningsExpanded.value && warningList.value) {
        warningsOverflow.value = warningList.value.scrollWidth > warningList.value.clientWidth;
    }
}
watch(() => [store.result?.warnings ?? store.view?.warnings, replacementNotice.value], async () => {
    await nextTick();
    measureWarnings();
});

const legend = ref<HTMLElement>();
const legendOverflow = ref(false);
let legendObserver : ResizeObserver | undefined;

watchEffect(() => {
    legendObserver?.disconnect();

    if (!legend.value || typeof ResizeObserver === 'undefined') {
        return;
    }

    legendObserver = new ResizeObserver(() => {
        if (!legendExpanded.value && legend.value) {
            legendOverflow.value = legend.value.scrollHeight > legend.value.clientHeight;
        }
    });
    legendObserver.observe(legend.value);
});

let media : MediaQueryList | undefined;
function resize() {
    wide.value = media?.matches ?? false;
}
onMounted(() => {
    media = window.matchMedia('(min-width: 1280px)');
    resize();
    media.addEventListener('change', resize);
});
onUnmounted(() => {
    legendObserver?.disconnect();
    warningObserver?.disconnect();
    media?.removeEventListener('change', resize);
    store.clearResult();
});

onMounted(() => {
    void store.load(props.api, props.useCase, props.patientId);
});
watch(() => [props.api, props.useCase, props.patientId] as const, () => {
    store.closeComparison();
    void store.load(props.api, props.useCase, props.patientId);
});

async function requery() {
    store.closeComparison();
    await store.apply();
    await nextTick();
    results.value?.$el.focus({ preventScroll: true });
    statusBar.value?.$el.scrollIntoView({ block: 'nearest' });
}

const baseline = computed(() => {
    const preset = store.descriptor?.presets.find((candidate) => candidate.id === store.profile?.preset);

    if (!store.descriptor || !store.view || !store.profile || !store.config || !preset) {
        return null;
    }

    return effectiveProfile(
        store.descriptor,
        store.profile.preset,
        { limit: store.profile.limit, minLabel: store.profile.minLabel },
        store.view.presetFeatureStates,
        store.config.filters,
    );
});
const customised = computed(() => {
    if (!baseline.value || !store.profile) {
        return false;
    }

    return !similarityJsonEqual(baseline.value.parameters, store.profile.parameters) ||
        !similarityJsonEqual(baseline.value.featureStates, store.profile.featureStates);
});
const limitInput = ref(String(store.limit));

watch(() => store.limit, (value) => {
    limitInput.value = String(value);
});

async function changeLimit(event : Event) {
    const input = event.target as HTMLInputElement;

    await store.setLimit(Number(input.value));
    limitInput.value = String(store.limit);
    input.value = limitInput.value;
}
const selectedPreset = computed(() => store.descriptor?.presets.find((p) => p.id === store.profile?.preset));
const hasWeights = computed(() => store.descriptor?.aggregation.kind === 'WEIGHTED_SUM' &&
    store.descriptor.parameters.some((p) => p.kind === 'WEIGHT_STEP' && p.visibility === 'USER' && p.modality !== null));
const sortSentence = computed(() => {
    if (selectedPreset.value?.sortMode === 'LABEL') {
        return hasWeights.value ? 'Sortiert nach Einstufung, innerhalb einer Stufe nach der Gewichtung.' :
            'Sortiert nach Einstufung, innerhalb einer Stufe nach dem Rangwert.';
    }

    return hasWeights.value ? 'Sortiert nach der Gewichtung. Die Einstufung folgt festen Regeln und ändert sich mit der Gewichtung nicht.' :
        'Sortiert nach dem Rangwert.';
});
const moreAtMinimum = computed(() => {
    if (!store.result?.counts.byLabel || !store.descriptor) {
        return false;
    }

    const minimum = store.descriptor.labels.find((l) => l.id === store.minLabel)?.rank ?? 0;
    const count = store.descriptor.labels.filter((l) => l.rank >= minimum)
        .reduce((sum, label) => sum + (store.result?.counts.byLabel?.[label.id] ?? 0), 0);

    return count > store.result.counts.returned;
});
const hasControls = computed(() => store.descriptor?.parameters.some((p) => p.visibility !== 'HIDDEN') ||
    store.config?.filters.some((p) => p.visibility !== 'HIDDEN'));
const missingLabels = computed(() => store.descriptor?.modalities.filter((m) =>
    (store.result?.queryAssessable ?? store.view?.queryAssessable)?.[m.id] === false).map((m) => m.label).join(', '));
const features = computed(() => store.result?.queryFeatures ?? store.view?.queryFeatures ?? []);
</script>
<template>
    <div
        class="min-w-0 space-y-2 text-sm font-normal break-normal hyphens-auto"
        lang="de"
    >
        <template v-if="store.config && store.profile && store.descriptor && store.view">
            <div class="grid min-w-0 gap-4 xl:grid-cols-[24rem_minmax(0,1fr)] xl:items-start">
                <div
                    class="min-w-0 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto"
                >
                    <VCButton
                        type="button"
                        size="sm"
                        color="neutral"
                        variant="outline"
                        class="w-full min-w-0 xl:hidden"
                        :theme-class="{ root: extend(similarityFocus), label: extend('min-w-0 flex-1 truncate text-left') }"
                        :aria-expanded="profileOpen"
                        @click="profileOpen = !profileOpen"
                    >
                        Profil anpassen<span
                            v-if="selectedPreset"
                            class="text-fg-muted font-normal"
                        > · {{ selectedPreset.label }}{{ customised ? ' (angepasst)' : '' }}</span>
                        <template #trailing>
                            <VCIcon
                                :name="profileOpen ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                                class="shrink-0"
                                aria-hidden="true"
                            />
                        </template>
                    </VCButton>
                    <div
                        v-show="wide || profileOpen"
                        class="space-y-2"
                    >
                        <h2
                            :id="`${prefix}-settings`"
                            class="section-label"
                        >
                            Einstellungen
                        </h2>
                        <div
                            role="group"
                            :aria-labelledby="`${prefix}-settings`"
                            class="space-y-2"
                        >
                            <DSimilarityMetricPicker
                                :metrics="store.config.metrics"
                                :value="store.profile.metric"
                                @update:value="store.setMetric"
                            />
                            <DSimilarityPresetPicker
                                :descriptor="store.descriptor"
                                :value="store.profile.preset"
                                :customised="customised"
                                @update:value="store.setPreset"
                            />
                            <div
                                class="space-y-2"
                            >
                                <DSimilarityParameterPanel
                                    :descriptor="store.descriptor"
                                    :parameters="store.profile.parameters"
                                    :preset="baseline?.parameters"
                                    :filters="store.config.filters"
                                    :query-assessable="store.result?.queryAssessable ?? store.view.queryAssessable"
                                    @update:parameter="store.setParameter"
                                />
                            </div>
                        </div>
                    </div>
                </div>
                <div class="min-w-0 flex flex-col gap-1">
                    <section
                        class="mb-2 min-w-0 rounded-md border border-border bg-bg px-3 py-2"
                        aria-label="Indexpatient"
                    >
                        <div class="flex min-w-0 items-center gap-2">
                            <div class="min-w-0 flex-1 overflow-hidden [&_p]:block [&_p]:truncate">
                                <slot
                                    name="summary"
                                    :summary="store.view.patient"
                                    variant="compact"
                                >
                                    –
                                </slot>
                            </div>
                            <button
                                type="button"
                                :class="similarityFocus"
                                class="shrink-0 text-xs font-semibold text-fg hover:underline"
                                :aria-expanded="detailsOpen"
                                @click="detailsOpen = !detailsOpen"
                            >
                                Details <VCIcon
                                    :name="detailsOpen ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                                    aria-hidden="true"
                                />
                            </button>
                        </div>
                        <div
                            v-if="detailsOpen"
                            class="py-2"
                        >
                            <slot
                                name="summary"
                                :summary="store.view.patient"
                                variant="full"
                            >
                                –
                            </slot>
                        </div>
                        <DSimilarityIndexStrip
                            :descriptor="store.descriptor"
                            :features="features"
                            :states="store.profile.featureStates"
                            @update:state="store.setFeatureState"
                        />
                    </section>
                    <p
                        v-if="!hasWeights && !hasControls && missingLabels"
                        class="px-[calc(0.75rem+1px)] text-xs text-fg-muted"
                    >
                        Keine vergleichbaren Angaben beim Indexpatienten: {{ missingLabels }}
                    </p>
                    <h2 class="sr-only">
                        Ähnliche Patienten
                    </h2>
                    <DSimilarityStatusBar
                        ref="statusBar"
                        :filters="store.config?.filters"
                        :parameters="store.profile?.parameters"
                        :counts="store.result?.counts"
                        :descriptor="store.descriptor"
                        :reason="store.requeryReason"
                        :status="store.status"
                        :message="store.status === 'error' || replacementNotice ? '' : store.message"
                        :notice="replacementNotice"
                    >
                        <VCButton
                            color="neutral"
                            variant="outline"
                            size="sm"
                            class="w-full sm:hidden"
                            :theme-class="{ root: extend(similarityFocus), label: extend('flex-1 text-left') }"
                            :aria-expanded="displayOpen"
                            :aria-controls="`${prefix}-display`"
                            @click="displayOpen = !displayOpen"
                        >
                            Anzeige
                            <template #trailing>
                                <VCIcon
                                    :name="displayOpen ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                                    aria-hidden="true"
                                />
                            </template>
                        </VCButton>
                        <div
                            :id="`${prefix}-display`"
                            :class="displayOpen ? 'flex' : 'hidden sm:flex'"
                            class="flex-wrap items-baseline gap-1"
                        >
                            <VCFormGroup
                                label-content="Mindestübereinstimmung"
                                :theme-class="{ root: 'flex min-w-0 flex-row items-baseline gap-1',
                                                label: 'text-xs font-semibold mb-0 whitespace-nowrap hyphens-none' }"
                            >
                                <template #label>
                                    <span :id="`${prefix}-minimum-label`">Mindestübereinstimmung</span>
                                </template>
                                <VCFormSelect
                                    :theme-class="{ trigger: extend(`${similarityFocus} px-2! gap-1!`), item: extend(similarityFocus) }"
                                    aria-label="Mindestübereinstimmung"
                                    :aria-labelledby="`${prefix}-minimum-label`"
                                    :model-value="store.minLabel"
                                    :options="store.descriptor.labels.map(label => ({ value: label.id, label: `${label.symbol} ${label.text}` }))"
                                    :disabled="store.status === 'loading'"
                                    @update:model-value="store.setMinLabel(String($event))"
                                />
                            </VCFormGroup>
                            <VCFormGroup
                                label-content="Anzahl"
                                :theme-class="{ root: 'flex min-w-0 flex-row items-baseline gap-1',
                                                label: 'text-xs font-semibold mb-0 whitespace-nowrap hyphens-none' }"
                            >
                                <template #label>
                                    <span :id="`${prefix}-limit-label`">Anzahl</span>
                                </template>
                                <VCFormInput
                                    v-model="limitInput"
                                    :theme-class="{ root: extend(`${similarityFocus} px-2!`) }"
                                    aria-label="Anzahl"
                                    :aria-labelledby="`${prefix}-limit-label`"
                                    type="number"
                                    :disabled="store.status === 'loading'"
                                    min="1"
                                    :max="store.config.limits.maxLimit"
                                    @change="changeLimit"
                                />
                            </VCFormGroup>
                        </div>
                    </DSimilarityStatusBar>
                    <div
                        class="flex min-w-0 items-start gap-1 px-[calc(0.75rem+1px)] text-xs leading-4 text-fg"
                        :class="warningsExpanded ? 'min-h-4' : 'h-4'"
                    >
                        <ul
                            :id="`${prefix}-warnings`"
                            ref="warningList"
                            aria-label="Hinweise zur Suche"
                            :title="replacementNotice || (store.result?.warnings ?? store.view.warnings)
                                .map(warning => `${warning.text} ${warning.items.join(' · ')}`).join(' · ')"
                            class="min-w-0 flex-1"
                            :class="warningsExpanded ? '' : 'flex h-4 gap-2 overflow-hidden whitespace-nowrap'"
                        >
                            <li v-if="replacementNotice">
                                {{ replacementNotice }}
                            </li>
                            <li
                                v-for="warning in (replacementNotice ? [] : store.result?.warnings ?? store.view.warnings)"
                                :key="warning.code"
                                class="min-w-0"
                                :class="warningsExpanded ? '' : 'flex shrink-0 items-center gap-1'"
                            >
                                <VCIcon
                                    name="fa6-solid:triangle-exclamation"
                                    class="text-warning-700 dark:text-warning-300"
                                    aria-hidden="true"
                                /> {{ warning.text }} {{ warning.items.join(' · ') }}
                            </li>
                        </ul>
                        <button
                            v-if="warningsOverflow || warningsExpanded"
                            type="button"
                            :class="similarityFocus"
                            class="shrink-0 text-xs leading-4 font-semibold hover:underline"
                            :aria-expanded="warningsExpanded"
                            :aria-controls="`${prefix}-warnings`"
                            @click="warningsExpanded = !warningsExpanded"
                        >
                            {{ warningsExpanded ? 'Weniger anzeigen' : 'Mehr anzeigen' }}
                        </button>
                    </div>
                    <div
                        v-if="store.result?.results.length"
                        class="px-[calc(0.75rem+1px)]"
                        :class="{ 'opacity-60': store.status === 'requerying' }"
                        :aria-busy="store.status === 'requerying' ? true : undefined"
                    >
                        <slot
                            name="overview"
                            :overview="store.result.overview"
                            :counts="store.result.counts"
                            variant="compact"
                        />
                    </div>
                    <div
                        :class="displayOpen ? 'block' : 'hidden sm:block'"
                        class="px-[calc(0.75rem+1px)] text-xs text-fg-muted"
                    >
                        <p
                            v-if="store.result?.labelLegend ?? store.view.labelLegend"
                            :id="`${prefix}-legend`"
                            ref="legend"
                            :class="{ 'line-clamp-3': !legendExpanded }"
                            class="whitespace-pre-line"
                        >
                            <span class="font-semibold text-fg">So wird eingestuft:</span> {{ store.result?.labelLegend ?? store.view.labelLegend }}
                        </p>
                        <VCButton
                            v-if="legendOverflow"
                            :theme-class="{ root: extend(similarityFocus) }"
                            size="sm"
                            color="neutral"
                            variant="ghost"
                            :aria-expanded="legendExpanded"
                            :aria-controls="`${prefix}-legend`"
                            class="-ms-2"
                            @click="legendExpanded = !legendExpanded"
                        >
                            {{ legendExpanded ? 'Weniger anzeigen' : 'Mehr anzeigen' }}
                        </VCButton>
                        <p>{{ sortSentence }}</p>
                    </div>
                    <VCAlert
                        v-if="store.status === 'error'"
                        role="alert"
                        color="error"
                        variant="soft"
                        size="sm"
                        icon="fa6-solid:circle-exclamation"
                    >
                        <VCAlertTitle
                            as="p"
                            :theme-class="{ root: 'text-sm font-semibold' }"
                        >
                            Die Suche konnte nicht ausgeführt werden.
                        </VCAlertTitle>
                        <p v-if="store.message !== 'Die Suche konnte nicht ausgeführt werden.'">
                            {{ store.message }}
                        </p>
                        <p v-if="store.result?.results.length">
                            Die Liste zeigt noch das Ergebnis der vorherigen Einstellungen.
                        </p>
                        <VCButton
                            class="self-start"
                            :theme-class="{ root: extend(similarityFocus) }"
                            color="neutral"
                            variant="outline"
                            size="sm"
                            @click="requery"
                        >
                            Erneut suchen
                        </VCButton>
                    </VCAlert>
                    <DSimilarityResultList
                        v-if="store.result || store.status === 'loading'"
                        ref="results"
                        class="mt-1"
                        :loading="store.status === 'loading' || store.status === 'requerying'"
                        :failed="store.status === 'error'"
                        :sort-mode="store.descriptor.presets.find((p) => p.id === store.profile?.preset)?.sortMode"
                        :descriptor="store.descriptor"
                        :rows="store.result?.results ?? []"
                        @compare="store.openComparison"
                    >
                        <template #summary="scope">
                            <slot
                                name="summary"
                                :summary="scope.row.summary"
                                :variant="scope.variant"
                            >
                                –
                            </slot>
                        </template>
                    </DSimilarityResultList>
                    <p
                        v-if="store.result?.results.length"
                        class="px-[calc(0.75rem+1px)] pt-2 text-xs tabular-nums text-fg-muted"
                    >
                        <template v-if="store.result.counts.eligible !== null">
                            {{ store.result.counts.returned.toLocaleString('de-DE') }} von
                            {{ store.result.counts.eligible.toLocaleString('de-DE') }} vergleichbaren Fällen angezeigt.
                            <template
                                v-if="store.result.counts.returned === store.limit &&
                                    moreAtMinimum"
                            >
                                Mehr Fälle über „Anzahl“.
                            </template>
                        </template>
                        <template v-else>
                            {{ store.result.counts.returned.toLocaleString('de-DE') }} Fälle angezeigt.
                        </template>
                    </p>
                </div>
            </div>
            <DSimilarityCompare
                v-if="store.comparison"
                :comparison="store.comparison"
                :patient="store.view.patient"
                :descriptor="store.descriptor"
                @close="store.closeComparison"
                @retry="store.retryComparison"
                @requery="requery"
            >
                <template
                    v-if="$slots.comparison"
                    #comparison="scope"
                >
                    <slot
                        name="comparison"
                        v-bind="scope"
                    />
                </template>
                <template #patient="scope">
                    <slot
                        name="summary"
                        :summary="scope.summary"
                        :variant="scope.variant"
                    >
                        –
                    </slot>
                </template>
                <template #summary="scope">
                    <slot
                        name="summary"
                        :summary="scope.row.summary"
                        :variant="scope.variant"
                    >
                        –
                    </slot>
                </template>
            </DSimilarityCompare>
        </template>
        <VCEmptyState
            v-if="store.status === 'error' && !store.view && store.availability[useCase.toUpperCase()] === 'no'"
            role="status"
            :theme-class="{ root: extend('rounded-md border border-solid border-border') }"
        >
            <template #default>
                <p class="text-sm font-semibold text-fg">
                    {{ store.message }}
                </p>
            </template>
            <template #icon>
                <VCIcon
                    name="fa6-solid:power-off"
                    aria-hidden="true"
                />
            </template>
        </VCEmptyState>
        <VCAlert
            v-else-if="store.status === 'error' && !store.view"
            role="alert"
            color="error"
            variant="soft"
            size="sm"
            icon="fa6-solid:circle-exclamation"
        >
            <VCAlertTitle
                as="p"
                :theme-class="{ root: 'text-sm font-semibold' }"
            >
                {{ store.errorTitle || store.message }}
            </VCAlertTitle>
            <p v-if="store.errorTitle && store.message !== store.errorTitle">
                {{ store.message }}
            </p><VCButton
                class="self-start"
                :theme-class="{ root: extend(similarityFocus) }"
                color="neutral"
                variant="outline"
                size="sm"
                @click="store.load(api, useCase, patientId)"
            >
                Erneut versuchen
            </VCButton>
        </VCAlert>
        <div
            v-if="store.status === 'loading' && !store.view"
            role="status"
            class="grid gap-4 xl:grid-cols-[24rem_minmax(0,1fr)] xl:items-start"
        >
            <div
                class="space-y-2 rounded-md border border-border bg-bg px-3 py-2"
                aria-hidden="true"
            >
                <VCPlaceholder
                    v-for="n in 3"
                    :key="n"
                    animation="wave"
                    class="h-4 w-full"
                />
            </div>
            <div class="min-w-0 space-y-3">
                <div
                    class="space-y-2 rounded-md border border-border bg-bg px-3 py-2"
                    aria-hidden="true"
                >
                    <VCPlaceholder
                        v-for="n in 2"
                        :key="n"
                        animation="wave"
                        class="h-4 w-full"
                    />
                </div>
                <p v-if="store.config">
                    <VCIcon
                        name="fa6-solid:spinner"
                        class="animate-spin"
                        aria-hidden="true"
                    /> Ähnliche Patienten werden gesucht …
                </p>
                <VCPlaceholder
                    v-if="store.config"
                    animation="wave"
                    width="20rem"
                    class="h-4 max-w-full"
                />
                <DSimilaritySkeletonRows />
            </div>
        </div>
    </div>
</template>
