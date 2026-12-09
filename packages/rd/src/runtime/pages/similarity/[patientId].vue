<script setup lang="ts">
import { computed, resolveComponent } from 'vue';
import { shortId } from '@dnpm-dip/kit';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { DSimilarityWorkspace, PageMetaKey, getPatientDirectoryFrom } from '@dnpm-dip/vue';
import { definePageMeta, useRoute } from '#imports';
import { injectHTTPClient } from '../../core/http-client';
import { PermissionName } from '../../domains';
import RSimilarityPatientSummary from '../../components/core/similarity/RSimilarityPatientSummary.vue';
import RSimilarityOverview from '../../components/core/similarity/RSimilarityOverview.vue';

definePageMeta({
    [PageMetaKey.NAVIGATION_TOP_ID]: 'rd',
    [PageMetaKey.NAVIGATION_SIDE_ID]: 'rd-search',
    [PageMetaKey.REQUIRED_PERMISSIONS]: [PermissionName.SIMILARITY_SEARCH],
});

const api = injectHTTPClient().similarity;
const route = useRoute();
const origin = typeof window === 'undefined' ? 'http://portal.local' : window.location.origin;
const NuxtLink = resolveComponent('NuxtLink');
const backLink = computed(() => {
    const directoryFrom = getPatientDirectoryFrom(route.query.from, 'rd', origin);

    if (directoryFrom) {
        return directoryFrom;
    }

    if (typeof route.query.from === 'string') {
        try {
            const url = new URL(route.query.from, origin);

            if (url.origin === origin && url.pathname.startsWith('/rd/query/')) {
                return url.pathname + url.search + url.hash;
            }
        } catch {
            return '/rd';
        }
    }

    return '/rd';
});
const indexCode = computed(() => shortId(String(route.params.patientId)));
const backLabel = computed(() => {
    const path = backLink.value.split(/[?#]/)[0] ?? '';

    if (path === '/rd/patients') {
        return 'Zu den eigenen Fällen';
    }

    if (/^\/rd\/query\/[^/]+\/patients\/[^/]+$/.test(path)) {
        return 'Zum Patienten';
    }

    return /^\/rd\/query\/[^/]+\/patients$/.test(path) ? 'Zur Trefferliste' : 'Zur Suche';
});
</script>
<template>
    <main
        aria-labelledby="similarity-title"
        class="min-w-0 [contain:inline-size]"
    >
        <header class="mb-4 flex items-center gap-2 sm:gap-4">
            <span
                class="flex size-10 sm:size-12 shrink-0 items-center justify-center rounded-xl
                         bg-gradient-to-br from-primary-500 to-primary-700 text-xl text-on-primary shadow-md"
            >
                <VCIcon name="fa6-solid:people-arrows" />
            </span>
            <div class="min-w-0 flex-1">
                <h1
                    id="similarity-title"
                    class="mb-0 text-xl sm:text-2xl font-bold tracking-tight"
                    tabindex="-1"
                >
                    Ähnliche Patienten
                </h1>
                <p
                    class="mb-0 truncate text-sm text-fg-muted"
                    :title="`Pseudonym ${String(route.params.patientId)}`"
                >
                    Seltene Erkrankungen · Indexpatient <span class="font-mono font-bold text-fg">{{ indexCode }}</span>
                </p>
            </div>
            <VCButton
                :as="NuxtLink"
                :to="backLink"
                color="neutral"
                variant="soft"
                size="sm"
                class="ms-auto shrink-0 hidden! sm:inline-flex!"
                :aria-label="backLabel"
            >
                <template #leading>
                    <VCIcon
                        name="fa6-solid:arrow-left"
                        aria-hidden="true"
                    />
                </template>{{ backLabel }}
            </VCButton>
            <VCButton
                :as="NuxtLink"
                :to="backLink"
                color="neutral"
                variant="soft"
                size="xs"
                class="ms-auto shrink-0 sm:hidden!"
                :aria-label="backLabel"
            >
                <VCIcon
                    name="fa6-solid:arrow-left"
                    aria-hidden="true"
                />
            </VCButton>
        </header>
        <DSimilarityWorkspace
            :api="api"
            use-case="RD"
            :patient-id="String(route.params.patientId)"
        >
            <template #summary="{ summary, variant, modality, matched }">
                <RSimilarityPatientSummary
                    :summary="summary"
                    :variant="variant"
                    :modality="modality"
                    :matched="matched"
                />
            </template>
            <template #comparison="{ summary, candidate }">
                <RSimilarityPatientSummary
                    :summary="summary"
                    :candidate="candidate"
                    variant="compare"
                />
            </template>
            <template #overview="{ overview, variant }">
                <RSimilarityOverview
                    :overview="overview"
                    :variant="variant"
                />
            </template>
        </DSimilarityWorkspace>
    </main>
</template>
