<script setup lang="ts">
import { extend } from '@vuecs/core';
import { shortId } from '@dnpm-dip/kit';
import {
    numberText,
    patientHref,
    scoreName,
    similarityFocus,
} from './utils';
import type { Explanation, MetricDescriptor, ModalityScore } from '@dnpm-dip/http-kit';
import {
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    watch,
    watchEffect,
} from 'vue';
import { VCButton } from '@vuecs/button';
import { VCAlert, VCAlertTitle } from '@vuecs/elements';
import { VCModal, VCModalContent, VCModalTitle } from '@vuecs/overlays';
import { VCIcon } from '@vuecs/icon';
import { VCPlaceholder } from '@vuecs/placeholder';
import type { Comparison } from '../../../stores/similarity-workspace/types';
import DSimilarityLabel from './DSimilarityLabel.vue';
import DSimilarityExplanation from './DSimilarityExplanation.vue';
import { similarityIcon } from './icons';
import type { SimilarityPatientScope, SimilarityRowScope } from './types';

defineSlots<{
    patient? : (scope : SimilarityPatientScope) => unknown,
    summary? : (scope : SimilarityRowScope) => unknown,
    comparison? : (scope : { summary : unknown, candidate : unknown }) => unknown
}>();

const props = defineProps<{
    descriptor : MetricDescriptor,
    comparison : Comparison,
    patient : unknown,
    useCase? : string,
    indexPatientId? : string
}>();
const candidateCode = computed(() => shortId(props.comparison.row.patientId));
const indexCode = computed(() => (props.indexPatientId ? shortId(props.indexPatientId) : ''));
const dialogName = computed(() => (indexCode.value ? `Vergleich ${indexCode.value} mit ${candidateCode.value}` : `Vergleich mit ${candidateCode.value}`));
const emit = defineEmits<{
    close : [],
    retry : [],
    requery : []
}>();
const title = ref<InstanceType<typeof VCModalTitle>>();
const hatch = 'bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--vc-color-fg-muted)_3px_5px)]';
const classificationExpanded = ref(false);
const classificationElement = ref<HTMLElement>();
const classificationOverflow = ref(false);
let classificationObserver : ResizeObserver | undefined;

watchEffect(() => {
    classificationObserver?.disconnect();

    if (!classificationElement.value || typeof ResizeObserver === 'undefined') {
        return;
    }

    classificationObserver = new ResizeObserver(() => {
        if (!classificationExpanded.value && classificationElement.value) {
            classificationOverflow.value = classificationElement.value.scrollHeight > classificationElement.value.clientHeight;
        }
    });
    classificationObserver.observe(classificationElement.value);
});
onUnmounted(() => classificationObserver?.disconnect());

const classificationCount = computed(() => {
    const e = props.comparison.explained?.explanation;

    return e ? e.matches.length + e.facts.length + e.notes.length : 0;
});
const classification = computed(() => {
    const e = props.comparison.explained?.explanation;

    if (!e || classificationExpanded.value) {
        return e;
    }

    let remaining = 3;
    const take = <T>(items : T[]) => {
        const result = items.slice(0, remaining);

        remaining -= result.length;

        return result;
    };

    return {
        ...e,
        matches: take(e.matches),
        facts: take(e.facts),
        notes: take(e.notes),
    } satisfies Explanation;
});
function sectionText(section : ModalityScore) {
    if (props.descriptor.aggregation.kind === 'WEIGHTED_SUM' && (section.w ?? section.step ?? 0) === 0) {
        return 'nicht gewichtet';
    }

    if (!section.assessable) {
        return 'nicht vergleichbar: fehlende Angaben bei einem der beiden Patienten oder Kriterium nicht anwendbar';
    }

    return section.contribution === null ? '' : `Beitrag zur Reihenfolge ${numberText(section.contribution)}`;
}
function sectionValue(section : ModalityScore) {
    if (!section.assessable || section.s === null) {
        return '–';
    }

    return props.descriptor.modalityScale.kind === 'PERCENTILE' ? `${numberText(section.s, 1)} %` : numberText(section.s);
}
const sections = computed(() => (props.comparison.explained?.modalities ?? []).map((m) => ({
    ...m,
    index: props.descriptor.modalities.findIndex((d) => d.id === m.modality),
}))
    .sort((a, b) => a.order - b.order || a.index - b.index));

const announcement = ref('');
const announcementReady = ref(false);
let announcementTimer : ReturnType<typeof setTimeout>;

onMounted(() => {
    announcementTimer = setTimeout(() => {
        announcementReady.value = true;
    }, 100);
});
onUnmounted(() => clearTimeout(announcementTimer));

watch(() => [props.comparison.status, props.comparison.message, announcementReady.value], async () => {
    await nextTick();

    if (!announcementReady.value) {
        return;
    }

    const texts = {
        loading: 'Vergleich wird geladen …',
        ready: 'Vergleich geladen',
        error: props.comparison.message,
        stale: props.comparison.message,
    };

    announcement.value = texts[props.comparison.status];
}, { immediate: true });

function retry() {
    emit('retry');
}
</script>
<template>
    <VCModal
        :open="true"
        @update:open="!$event && emit('close')"
    >
        <VCModalContent
            :theme-variant="{ size: 'xl' }"
            :aria-label="dialogName"
            aria-modal="true"
            :aria-describedby="undefined"
            class="flex! h-[90vh] min-h-[90vh] max-h-[90vh]! w-full flex-col gap-0! overflow-hidden rounded-md! border border-border bg-bg p-0!
                   text-sm font-normal break-normal hyphens-auto"
            lang="de"
            @open-auto-focus="$event.preventDefault(); title?.$el.focus()"
        >
            <header class="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-bg px-4 py-3">
                <VCModalTitle
                    ref="title"
                    as="h2"
                    tabindex="-1"
                    class="flex-1 sm:flex-none text-lg font-bold outline-none!"
                >
                    Vergleich <template v-if="indexCode">
                        <span class="font-mono">{{ indexCode }}</span><span
                            aria-hidden="true"
                        > ↔ </span><span class="sr-only"> mit </span>
                    </template><template
                        v-else
                    >
                        mit
                    </template><span class="font-mono">{{ candidateCode }}</span>
                </VCModalTitle>
                <p class="basis-full order-last sm:basis-auto sm:order-none flex flex-wrap items-center gap-1 text-sm tabular-nums text-fg-muted">
                    <DSimilarityLabel
                        :label="descriptor.labels.find((l) => l.id === comparison.row.label)"
                        noun
                    />
                    Rang {{ comparison.row.rank }} · {{ scoreName(descriptor.aggregation.kind) }}
                    {{ numberText(comparison.row.S) }}
                </p>
                <VCButton
                    v-if="useCase"
                    as="a"
                    :href="patientHref(useCase, comparison.row.patientId)"
                    target="_blank"
                    rel="noopener"
                    :theme-class="{ root: extend(similarityFocus) }"
                    class="ms-auto"
                    color="neutral"
                    variant="outline"
                    size="xs"
                >
                    <VCIcon
                        name="fa6-solid:arrow-up-right-from-square"
                        aria-hidden="true"
                    /> Patient öffnen<span class="sr-only"> {{ candidateCode }} (neuer Tab)</span>
                </VCButton>
                <VCButton
                    :theme-class="{ root: extend(similarityFocus) }"
                    :class="{ 'ms-auto': !useCase }"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    aria-label="Schließen"
                    @click="emit('close')"
                >
                    <VCIcon
                        name="fa6-solid:xmark"
                        aria-hidden="true"
                    />
                </VCButton>
            </header>
            <div
                role="region"
                aria-label="Vergleich im Detail"
                tabindex="0"
                :class="similarityFocus"
                class="m-1 min-h-0 flex-1 overflow-auto px-3 py-2 text-sm"
            >
                <section
                    v-if="comparison.status === 'ready' && classification && classificationCount"
                    class="grid grid-cols-2 gap-x-3 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,10rem)]"
                >
                    <h3 class="section-label col-span-full">
                        Einstufung
                    </h3>
                    <div
                        ref="classificationElement"
                        role="table"
                        aria-label="Einstufung"
                        aria-colcount="4"
                        class="col-span-full grid grid-cols-subgrid"
                    >
                        <DSimilarityExplanation
                            :explanation="classification"
                            :descriptor="descriptor"
                            :row="comparison.explained!"
                            :modality="null"
                            label="Einstufung"
                            variant="compare"
                        />
                    </div>
                    <VCButton
                        v-if="classificationCount > 3 || classificationOverflow"
                        :theme-class="{ root: extend(similarityFocus) }"
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        class="-ms-2 justify-self-start"
                        :aria-expanded="classificationExpanded"
                        @click="classificationExpanded = !classificationExpanded"
                    >
                        {{ classificationExpanded ? 'Weniger anzeigen' : `Alle ${classificationCount} anzeigen` }}
                    </VCButton>
                </section>
                <div
                    role="table"
                    aria-colcount="4"
                    :aria-busy="comparison.status === 'loading' ? true : undefined"
                    aria-label="Patientenvergleich"
                    class="grid min-w-0 grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,10rem)]"
                >
                    <div
                        role="row"
                        class="sticky -top-2 z-10 col-span-full grid grid-cols-subgrid border-b border-border bg-bg py-1"
                    >
                        <span
                            role="columnheader"
                            class="hidden sm:block"
                        ><span class="sr-only">Bereich</span></span>
                        <span
                            role="columnheader"
                            aria-colindex="2"
                            class="section-label"
                        >
                            Indexpatient
                        </span>
                        <span
                            role="columnheader"
                            aria-colindex="3"
                            class="section-label"
                        >Vergleichsfall</span>
                        <span
                            role="columnheader"
                            class="hidden sm:block"
                        ><span class="sr-only">Beziehung</span></span>
                    </div>
                    <slot
                        name="comparison"
                        :summary="patient"
                        :candidate="comparison.row.summary"
                    >
                        <div
                            role="row"
                            class="col-span-full grid grid-cols-subgrid py-2"
                        >
                            <section
                                role="cell"
                                aria-colindex="2"
                                class="min-w-0 sm:col-start-2"
                            >
                                <slot
                                    name="patient"
                                    :summary="patient"
                                    variant="full"
                                >
                                    –
                                </slot>
                            </section>
                            <section
                                role="cell"
                                aria-colindex="3"
                                class="min-w-0 border-l border-border pl-4"
                            >
                                <slot
                                    name="summary"
                                    :row="comparison.row"
                                    variant="full"
                                >
                                    –
                                </slot>
                            </section>
                        </div>
                    </slot>
                    <p
                        v-if="comparison.status === 'loading'"
                        role="row"
                        aria-hidden="true"
                        class="col-span-full"
                    >
                        <span
                            role="cell"
                            aria-colspan="4"
                        ><VCIcon
                            name="fa6-solid:spinner"
                            class="animate-spin"
                        /> Vergleich wird geladen …</span>
                    </p>
                    <template v-if="comparison.status === 'loading'">
                        <div
                            v-for="n in 3"
                            :key="n"
                            role="row"
                            class="col-span-full"
                        >
                            <div
                                role="cell"
                                aria-colspan="4"
                                class="space-y-2 py-3"
                            >
                                <VCPlaceholder
                                    animation="wave"
                                    width="33%"
                                    class="h-4"
                                />
                                <VCPlaceholder
                                    animation="wave"
                                    class="h-4 w-full"
                                />
                            </div>
                        </div>
                    </template>
                    <template v-if="comparison.status === 'ready' && comparison.explained">
                        <template
                            v-for="section in sections"
                            :key="section.modality"
                        >
                            <div
                                role="row"
                                class="col-span-full scroll-mt-12 border-t border-border pt-3"
                            >
                                <div
                                    role="cell"
                                    aria-colspan="4"
                                    class="flex flex-wrap items-center gap-3"
                                >
                                    <h3 class="section-label mb-0 w-36">
                                        <VCIcon
                                            class="text-criterion"
                                            :name="similarityIcon(descriptor.modalities[section.index]?.icon ?? '')"
                                        />
                                        {{ descriptor.modalities[section.index]?.label }}
                                    </h3>
                                    <div
                                        v-if="descriptor.modalityScale.kind !== 'NONE'"
                                        class="w-24 text-xs tabular-nums"
                                        :aria-label="`${descriptor.modalities[section.index]?.label}: ${sectionValue(section)}`"
                                    >
                                        <span class="block text-right">{{ sectionValue(section) }}</span>
                                        <div
                                            class="relative my-px h-1.5"
                                            aria-hidden="true"
                                        >
                                            <div
                                                class="absolute inset-x-0 top-px h-1 rounded-full bg-fg/10"
                                                :class="{ [hatch]: !section.assessable }"
                                            >
                                                <div
                                                    v-if="section.assessable && section.s !== null"
                                                    class="h-1 rounded-full bg-criterion"
                                                    :style="{
                                                        width: `${section.s *
                                                            (descriptor.modalityScale.kind === 'UNIT_INTERVAL' ? 100 : 1)}%`,
                                                    }"
                                                />
                                            </div>
                                            <span class="absolute right-0 top-0 h-1.5 w-px bg-fg-muted" />
                                        </div>
                                    </div>
                                    <span
                                        v-if="sectionText(section)"
                                        class="text-xs tabular-nums text-fg-muted"
                                    >{{ sectionText(section) }}</span>
                                </div>
                            </div>
                            <DSimilarityExplanation
                                :explanation="section.explanation"
                                :descriptor="descriptor"
                                :row="comparison.explained"
                                :modality="section.modality"
                                :label="descriptor.modalities[section.index]?.label"
                                variant="compare"
                            />
                        </template>
                    </template>
                    <template v-else-if="comparison.status === 'error' || comparison.status === 'stale'">
                        <div
                            role="row"
                            class="col-span-full"
                        >
                            <div
                                role="cell"
                                aria-colspan="4"
                            >
                                <VCAlert
                                    role="alert"
                                    color="error"
                                    variant="soft"
                                    size="sm"
                                    class="col-span-full"
                                    icon="fa6-solid:circle-exclamation"
                                >
                                    <VCAlertTitle
                                        as="p"
                                        :theme-class="{ root: 'text-sm font-semibold' }"
                                    >
                                        {{ comparison.errorTitle || comparison.message }}
                                    </VCAlertTitle>
                                    <p v-if="comparison.errorTitle && comparison.message !== comparison.errorTitle">
                                        {{ comparison.message }}
                                    </p>
                                    <VCButton
                                        v-if="comparison.status === 'error'"
                                        class="self-start"
                                        :theme-class="{ root: extend(similarityFocus) }"
                                        color="neutral"
                                        variant="outline"
                                        size="sm"
                                        @click="retry"
                                    >
                                        Erneut versuchen
                                    </VCButton>
                                    <VCButton
                                        v-else
                                        class="self-start"
                                        :theme-class="{ root: extend(similarityFocus) }"
                                        color="neutral"
                                        variant="outline"
                                        size="sm"
                                        @click="emit('requery')"
                                    >
                                        Neu suchen
                                    </VCButton>
                                </VCAlert>
                            </div>
                        </div>
                    </template>
                </div>
            </div>
            <p
                role="status"
                class="sr-only"
            >
                {{ announcement }}
            </p>
        </VCModalContent>
    </VCModal>
</template>
