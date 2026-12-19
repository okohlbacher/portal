<script setup lang="ts">
import DSimilarityLabel from './DSimilarityLabel.vue';
import { VCPlaceholder } from '@vuecs/placeholder';
import { VCIcon } from '@vuecs/icon';
import type { Counts, MetricDescriptor } from '@dnpm-dip/http-kit';

defineProps<{
    counts? : Counts,
    descriptor? : MetricDescriptor,
    reason? : string,
    status? : string,
    message? : string,
    notice? : string,
    /** One line on what "vergleichbar" means while the search is restricted. */
    eligibleNote? : string,
    eligibleTitle? : string
}>();
</script>
<template>
    <section class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-[calc(0.75rem+1px)] text-xs tabular-nums">
        <div
            aria-live="polite"
            class="contents"
        >
            <p
                v-if="counts"
                class="hyphens-none"
            >
                {{ counts.checked.toLocaleString('de-DE') }} Fälle geprüft<span v-if="counts.eligible !== null">, davon
                    {{ counts.eligible.toLocaleString('de-DE') }} vergleichbar</span> ·
                {{ counts.returned.toLocaleString('de-DE') }} angezeigt
            </p>
            <VCPlaceholder
                v-else-if="descriptor && status === 'loading'"
                animation="wave"
                width="20rem"
                class="h-4 max-w-full"
            />
            <p
                v-if="counts && descriptor"
                class="flex min-w-0 max-w-full flex-wrap gap-x-2 gap-y-1"
            >
                <span
                    v-for="label in descriptor.labels.filter((l) => (counts?.byLabel?.[l.id] ?? 0) > 0)"
                    :key="label.id"
                    class="whitespace-nowrap"
                >
                    <DSimilarityLabel :label="label" /> {{ counts.byLabel?.[label.id]?.toLocaleString('de-DE') }}
                </span>
            </p>
            <p
                v-if="counts && counts.eligible !== null && eligibleNote"
                class="min-w-0 basis-full truncate text-fg-muted"
                :title="eligibleTitle || eligibleNote"
                data-testid="similarity-eligible-note"
            >
                {{ eligibleNote }}
            </p>
            <p
                v-if="descriptor && (status === 'loading' || status === 'requerying')"
                role="status"
                class="order-last min-w-0 basis-full whitespace-normal"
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
                class="order-last min-w-0 basis-full truncate"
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
                class="order-last basis-full"
            >
                {{ message }}
            </p>
        </div>
        <div class="min-w-0 max-sm:basis-full sm:ms-auto">
            <slot />
        </div>
    </section>
</template>
