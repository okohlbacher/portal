<script setup lang="ts">
import { mtbSimilarityOverviewSchema } from '../../../domains/similarity/schemas';
import { DFact } from '@dnpm-dip/vue';
import {
    computed,
    nextTick,
    onUnmounted,
    ref,
    useId,
    watch,
    watchEffect,
} from 'vue';

const responseHeading = useId();
const expanded = ref(false);
const content = ref<HTMLElement>();
const overflow = ref(false);
let observer : ResizeObserver | undefined;

watchEffect(() => {
    observer?.disconnect();

    if (!content.value || typeof ResizeObserver === 'undefined') {
        return;
    }

    observer = new ResizeObserver(measure);
    observer.observe(content.value);
});
onUnmounted(() => observer?.disconnect());

const props = withDefaults(defineProps<{
    overview : unknown,
    hitLabel? : string,
    variant? : 'compact' | 'full'
}>(), { variant: 'full' });
const count = (value : number) => value.toLocaleString('de-DE');
function measure() {
    if (!expanded.value && content.value) {
        overflow.value = content.value.scrollHeight > content.value.clientHeight || content.value.scrollWidth > content.value.clientWidth;
    }
}
watch(() => props.overview, async () => {
    await nextTick();
    measure();
});

const data = computed(() => {
    const parsed = mtbSimilarityOverviewSchema.safeParse(props.overview);

    return parsed.success ? parsed.data : null;
});
const hitsText = computed(() => {
    const hits = data.value?.hits ?? 0;

    return `${count(hits)} Treffer${props.hitLabel ? ` (Übereinstimmung ab ${props.hitLabel})` : ''}`;
});
const noFollowUp = computed(() => data.value?.evaluable === 0);
const respondersText = computed(() => {
    const d = data.value;

    if (!d || d.responders === null) {
        return '';
    }

    return d.evaluable ? `${count(d.responders)} von ${count(d.evaluable)} auswertbaren Fällen` : count(d.responders);
});
const compact = computed(() => {
    const d = data.value;

    if (!d) {
        return '';
    }

    const values = [];

    if (d.withRecommendation !== null) {
        values.push(`${count(d.withRecommendation)} mit Empfehlung`);
    }

    if (d.therapyStarted !== null) {
        values.push(`${count(d.therapyStarted)} mit begonnener Therapie`);
    }

    if (d.evaluable !== null && d.evaluable > 0) {
        values.push(`${count(d.evaluable)} mit Verlaufsdaten`);
    }

    return `${hitsText.value}${values.length ? `: ${values.join(' · ')}` : ''}`;
});
const responses = computed(() => {
    const d = data.value;

    if (!d) {
        return '';
    }

    if (noFollowUp.value) {
        return 'Keine Verlaufsdaten: Ansprechen nicht auswertbar.';
    }

    const values = [];

    if (d.bestResponse) {
        const distribution = Object.entries(d.bestResponse).map(([code, n]) => `${code} ${count(n)}`).join(' · ');

        values.push(`Bestes Ansprechen: ${distribution}`);
    }

    if (respondersText.value) {
        values.push(`Objektives Ansprechen (CR/PR): ${respondersText.value}`);
    }

    return values.join(' · ');
});
</script>
<template>
    <section
        v-if="overview !== null"
        aria-label="Ergebnisübersicht"
        data-testid="mtb-similarity-overview"
        :class="variant === 'compact' ? 'min-h-4 sm:min-h-8 min-w-0 text-xs font-normal tabular-nums' : 'space-y-3 text-sm tabular-nums'"
    >
        <p
            v-if="!data"
            class="text-fg-muted"
        >
            Übersicht nicht verfügbar
        </p>
        <p
            v-else-if="data.hits === 0"
            role="status"
        >
            {{ hitLabel ? `Kein Treffer (Übereinstimmung ab ${hitLabel}); die Liste zeigt schwächere Übereinstimmungen.` :
                'Kein Fall erreicht die Trefferschwelle.' }}
        </p>
        <div
            v-else-if="variant === 'compact'"
            class="flex items-start gap-1"
        >
            <p
                ref="content"
                class="min-w-0 flex-1 text-xs"
                :class="expanded ? '' : 'h-4 line-clamp-1'"
                :title="responses ? `${compact} · ${responses}` : compact"
            >
                {{ compact }}<span v-if="responses"> · {{ responses }}</span>
            </p>
            <button
                v-if="overflow || expanded"
                type="button"
                class="shrink-0 text-xs font-semibold text-fg hover:underline focus-visible:outline-2
                       focus-visible:outline-offset-2 focus-visible:outline-primary-500 focus:shadow-none"
                :aria-expanded="expanded"
                @click="expanded = !expanded"
            >
                {{ expanded ? 'Weniger anzeigen' : 'Mehr anzeigen' }}
            </button>
        </div>
        <template v-else>
            <div class="entity-card grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-4">
                <DFact label="Treffer">
                    {{ count(data.hits) }}
                </DFact>
                <DFact label="Mit Empfehlung">
                    {{ data.withRecommendation === null ? '–' : count(data.withRecommendation) }}
                </DFact>
                <DFact label="Therapie begonnen">
                    {{ data.therapyStarted === null ? '–' : count(data.therapyStarted) }}
                </DFact>
                <DFact label="Auswertbar">
                    {{ data.evaluable === null ? '–' : count(data.evaluable) }}
                </DFact>
                <DFact label="Ansprechen">
                    {{ noFollowUp ? 'nicht auswertbar (keine Verlaufsdaten)' : respondersText || '–' }}
                </DFact>
            </div>
            <section
                v-if="data.bestResponse && !noFollowUp"
                :aria-labelledby="responseHeading"
            >
                <h2
                    :id="responseHeading"
                    class="section-label mt-2"
                >
                    Bestes Ansprechen
                </h2>
                <div
                    class="entity-card grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-4"
                >
                    <DFact
                        v-for="(n, response) in data.bestResponse"
                        :key="response"
                        :label="response"
                    >
                        {{ count(n) }}
                    </DFact>
                </div>
            </section>
        </template>
    </section>
</template>
