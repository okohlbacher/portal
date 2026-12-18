<script setup lang="ts">
import { featureStateText, similarityFocus } from './utils';
import type { FeatureState, MetricDescriptor, QueryFeature } from '@dnpm-dip/http-kit';
import { similarityIcon } from './icons';
import {
    VCDropdownMenu,
    VCDropdownMenuContent,
    VCDropdownMenuRadioGroup,
    VCDropdownMenuRadioItem,
    VCDropdownMenuTrigger,
} from '@vuecs/overlays';
import { VCIcon } from '@vuecs/icon';
import {
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    watch,
} from 'vue';

const props = defineProps<{
    descriptor : MetricDescriptor,
    features : QueryFeature[],
    states : Record<string, string>
}>();
const expanded = ref(false);
const userExpanded = ref(false);
const overflow = ref(false);
const flow = ref<HTMLElement>();
let observer : ResizeObserver | undefined;
function revealFocused(event : FocusEvent) {
    const chip = event.target as HTMLElement;

    if (!expanded.value && flow.value && chip.getBoundingClientRect().bottom + flow.value.scrollTop >
        flow.value.getBoundingClientRect().top + flow.value.clientHeight) {
        expanded.value = true;
    }
}
function leaveRegion(event : FocusEvent) {
    if (!userExpanded.value && !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) {
        expanded.value = false;
    }
}
function toggleExpanded() {
    expanded.value = !expanded.value;
    userExpanded.value = expanded.value;
}

// Compare the collapsed element's actual heights so the disclosure follows overflow at every font size.
function measure() {
    if (!expanded.value) {
        overflow.value = (flow.value?.scrollHeight ?? 0) > (flow.value?.clientHeight ?? 0);
    }
}
onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);

        if (flow.value) {
            observer.observe(flow.value);
        }
    }

    measure();
});
onUnmounted(() => {
    observer?.disconnect();
});
watch(() => props.features, async () => {
    await nextTick();
    measure();
});

const emit = defineEmits<{ 'update:state' : [id : string, state : FeatureState] }>();
function stateText(id : string) {
    return featureStateText(props.states[id] ?? 'ON');
}
const groups = computed(() => {
    const ordered = [...props.descriptor.modalities.map((m) => ({
        id: m.id as string | null,
        label: m.label,
        icon: m.icon,
    })), {
        id: null,
        label: '',
        icon: '',
    }];

    return ordered.flatMap((modality) => {
        const features = props.features.filter((f) => f.modality === modality.id);
        const names = [...new Set(features.map((f) => f.group))];

        return names.map((group) => ({
            modality,
            group,
            features: features.filter((f) => f.group === group),
        }));
    }).filter((g) => g.features.length);
});
</script>
<template>
    <section
        v-if="features.length"
        aria-label="Merkmale des Indexpatienten"
        class="mt-1 min-w-0 text-xs"
        @focusout="leaveRegion"
    >
        <div class="flex flex-wrap items-center justify-between gap-1 text-fg-muted sm:flex-nowrap">
            <p>Merkmale des Indexpatienten – zum Festlegen auswählen</p>
            <button
                v-if="overflow"
                type="button"
                :class="similarityFocus"
                class="min-w-0 text-xs font-semibold text-fg hover:underline max-sm:min-h-6"
                :aria-expanded="expanded"
                @click="toggleExpanded"
            >
                {{ expanded ? 'Weniger anzeigen' : `Alle ${features.length} Merkmale anzeigen` }}
                <VCIcon
                    :name="expanded ? 'fa6-solid:chevron-up' : 'fa6-solid:chevron-down'"
                    aria-hidden="true"
                />
            </button>
        </div>
        <div
            ref="flow"
            class="feature-flow flex flex-wrap gap-x-3 gap-y-1 overflow-hidden"
            :class="{ 'max-h-12 overflow-hidden max-sm:max-h-13': !expanded }"
            @focusin="revealFocused"
        >
            <span
                v-for="(group, index) in groups"
                :key="index"
                class="inline-flex min-w-0 max-w-full flex-wrap gap-1"
            >
                <span
                    v-for="(feature, featureIndex) in group.features"
                    :key="feature.id"
                    class="inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap"
                >
                    <span
                        v-if="featureIndex === 0"
                        class="text-xs text-fg-muted"
                    >
                        <span
                            v-if="index === 0 || groups[index - 1]?.modality.id !== group.modality.id"
                            class="font-semibold"
                        ><VCIcon
                            v-if="group.modality.icon"
                            :name="similarityIcon(group.modality.icon)"
                            class="text-criterion"
                            aria-hidden="true"
                        /> {{ group.modality.label }}</span> {{ group.group ?? '' }}
                    </span>
                    <VCDropdownMenu :modal="false">
                        <VCDropdownMenuTrigger as-child>
                            <button
                                type="button"
                                class="inline-flex min-w-0 max-w-full items-center gap-1 overflow-hidden whitespace-nowrap
                                       rounded-full border border-border bg-bg px-2 py-0.5 text-xs max-sm:min-h-6
                                       hover:border-primary-500 hover:bg-bg-muted focus-visible:outline-2
                                       focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                                :class="[similarityFocus, { 'border-2 border-primary-500 py-px': states[feature.id] === 'MUST',
                                                            'text-fg-muted': states[feature.id] === 'IGNORE' || !feature.active }]"
                                :title="`${feature.display}${!feature.active ? ' · Wird mit den aktuellen Einstellungen nicht verglichen' : ''}`"
                                :disabled="!feature.settable || !descriptor.featureStates.states.length"
                                :aria-label="`${feature.display}: ${stateText(feature.id)}`"
                            >
                                <VCIcon
                                    v-if="states[feature.id] === 'MUST'"
                                    name="fa6-solid:lock"
                                    aria-hidden="true"
                                />
                                <span
                                    class="truncate"
                                    :class="{ 'line-through': states[feature.id] === 'IGNORE' }"
                                    :title="feature.display"
                                >{{ feature.display }}</span>
                                <span v-if="states[feature.id] && states[feature.id] !== 'ON'">· {{ stateText(feature.id) }}</span>
                                <span v-if="!feature.active && states[feature.id] !== 'IGNORE'">· nicht verglichen</span>
                                <VCIcon
                                    v-if="feature.settable && descriptor.featureStates.states.length"
                                    class="ms-1 shrink-0"
                                    name="fa6-solid:chevron-down"
                                    aria-hidden="true"
                                />
                            </button>
                        </VCDropdownMenuTrigger>
                        <VCDropdownMenuContent>
                            <VCDropdownMenuRadioGroup
                                :model-value="states[feature.id] ?? 'ON'"
                                @update:model-value="emit('update:state', feature.id, $event as FeatureState)"
                            >
                                <VCDropdownMenuRadioItem
                                    v-for="state in (['ON', ...descriptor.featureStates.states] as FeatureState[])"
                                    :key="state"
                                    :value="state"
                                    :class="similarityFocus"
                                    class="text-xs data-[highlighted]:bg-bg-muted focus:ring-0 focus:[box-shadow:none]!
                                           focus-visible:outline-2 focus-visible:outline-solid
                                           focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                                >
                                    <VCIcon
                                        v-if="(states[feature.id] ?? 'ON') === state"
                                        name="fa6-solid:check"
                                        aria-hidden="true"
                                    /> {{ featureStateText(state, true) }}
                                </VCDropdownMenuRadioItem>
                            </VCDropdownMenuRadioGroup>
                        </VCDropdownMenuContent>
                    </VCDropdownMenu>
                </span>
            </span>
        </div>
    </section>
</template>
