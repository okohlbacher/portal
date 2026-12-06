<script setup lang="ts">
import { computed } from 'vue';
import DSimilarityLabel from './DSimilarityLabel.vue';
import { VCPlaceholder } from '@vuecs/placeholder';
import { VCIcon } from '@vuecs/icon';
import type {
    Counts,
    MetricDescriptor,
    ParameterSpec,
} from '@dnpm-dip/http-kit';

const props = defineProps<{
    counts? : Counts,
    filters? : ParameterSpec[],
    parameters? : Record<string, unknown>,
    descriptor? : MetricDescriptor,
    reason? : string,
    status? : string,
    message? : string,
    notice? : string
}>();
const searched = computed(() => {
    const filters = props.filters?.filter((filter) => filter.kind === 'BOOLEAN') ?? [];

    const excluded = filters.some((filter) => props.parameters?.[filter.id] === false);
    const included = filters.some((filter) => props.parameters?.[filter.id] === true);

    return excluded && included ?
        `Durchsucht: ${filters.filter((filter) => props.parameters?.[filter.id] === true).map((filter) => filter.label).join(' und ')} ·` : '';
});
</script>
<template>
    <section
        class="min-w-0 px-[calc(0.75rem+1px)] tabular-nums grid grid-cols-1 items-center
               gap-x-1 gap-y-1 text-xs sm:grid-cols-[auto_minmax(0,1fr)]"
    >
        <div
            aria-live="polite"
            class="contents"
        >
            <div class="col-span-full flex flex-wrap items-center gap-x-2 gap-y-1 xl:flex-nowrap">
                <p
                    v-if="counts"
                    class="min-w-0 flex-[1_1_16rem] hyphens-none xl:flex xl:items-center xl:gap-1"
                >
                    <span
                        v-if="searched"
                        class="min-w-0 xl:truncate"
                        :title="searched"
                    >{{ searched }}{{ ' ' }}</span>
                    <span class="shrink-0">
                        {{ counts.checked.toLocaleString('de-DE') }} Fälle geprüft<span v-if="counts.eligible !== null">, davon
                            {{ counts.eligible.toLocaleString('de-DE') }} vergleichbar</span> ·
                        {{ counts.returned.toLocaleString('de-DE') }} angezeigt
                    </span>
                </p>
                <VCPlaceholder
                    v-else-if="descriptor && status === 'loading'"
                    animation="wave"
                    width="20rem"
                    class="h-4 max-w-full"
                />
                <p
                    v-if="counts && descriptor"
                    class="flex min-w-0 max-w-full flex-wrap gap-x-0.5 gap-y-1 xl:shrink-0 xl:flex-nowrap"
                >
                    <span
                        v-for="label in descriptor.labels.filter((l) => (counts?.byLabel?.[l.id] ?? 0) > 0)"
                        :key="label.id"
                    >
                        <DSimilarityLabel
                            :label="label"
                            size="xs"
                        /> {{ counts.byLabel?.[label.id]?.toLocaleString('de-DE') }}
                    </span>
                </p>
            </div>
            <p
                v-if="descriptor && (status === 'loading' || status === 'requerying')"
                role="status"
                class="col-start-1 row-start-3 min-w-0 whitespace-normal sm:col-start-2 sm:row-start-2"
            >
                <VCIcon
                    name="fa6-solid:spinner"
                    class="animate-spin"
                    aria-hidden="true"
                />
                {{ status === 'loading' ? 'Ähnliche Patienten werden gesucht …' : 'Ergebnis wird aktualisiert …' }}
            </p>
            <p
                v-else-if="reason"
                class="col-start-1 row-start-3 min-w-0 truncate sm:col-start-2 sm:row-start-2"
                :title="reason"
            >
                {{ reason }}
            </p>
            <p
                v-if="notice"
                class="sr-only"
            >
                {{ notice }}
            </p>
            <p
                v-if="message"
                role="alert"
                class="col-span-full"
            >
                {{ message }}
            </p>
        </div>
        <div class="col-span-full min-w-0 sm:col-span-1 col-start-1 row-start-2">
            <slot />
        </div>
    </section>
</template>
