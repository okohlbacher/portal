<script setup lang="ts">
import { computed, resolveComponent } from 'vue';
import { shortId } from '@dnpm-dip/kit';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { DSimilarityWorkspace, PageMetaKey, getPatientDirectoryFrom } from '@dnpm-dip/vue';
import { definePageMeta, useRoute } from '#imports';
import { injectHTTPClient } from '../../core/http-client';
import { PermissionName } from '../../domains';
import MSimilarityPatientSummary from '../../components/core/similarity/MSimilarityPatientSummary.vue';
import MSimilarityOverview from '../../components/core/similarity/MSimilarityOverview.vue';

definePageMeta({
    [PageMetaKey.NAVIGATION_TOP_ID]: 'mtb',
    [PageMetaKey.NAVIGATION_SIDE_ID]: 'mtb-search',
    [PageMetaKey.REQUIRED_PERMISSIONS]: [PermissionName.SIMILARITY_SEARCH],
});

const api = injectHTTPClient().similarity;
const route = useRoute();
const origin = typeof window === 'undefined' ? 'http://portal.local' : window.location.origin;
const NuxtLink = resolveComponent('NuxtLink');
const backLink = computed(() => {
    const directoryFrom = getPatientDirectoryFrom(route.query.from, 'mtb', origin);

    if (directoryFrom) {
        return directoryFrom;
    }

    if (typeof route.query.from === 'string') {
        try {
            const url = new URL(route.query.from, origin);

            if (url.origin === origin && url.pathname.startsWith('/mtb/query/')) {
                return url.pathname + url.search + url.hash;
            }
        } catch {
            return '/mtb';
        }
    }

    return '/mtb';
});
const indexCode = computed(() => shortId(String(route.params.patientId)));
const backLabel = computed(() => {
    const path = backLink.value.split(/[?#]/)[0] ?? '';

    if (path === '/mtb/patients') {
        return 'Zu den eigenen Fällen';
    }

    if (/^\/mtb\/query\/[^/]+\/patients\/[^/]+$/.test(path)) {
        return 'Zum Patienten';
    }

    return /^\/mtb\/query\/[^/]+\/patients$/.test(path) ? 'Zur Trefferliste' : 'Zur Suche';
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
                    Molekulares Tumorboard · Indexpatient <span class="font-mono font-bold text-fg">{{ indexCode }}</span>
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
            use-case="MTB"
            :patient-id="String(route.params.patientId)"
        >
            <template #summary="{ summary, variant, modality }">
                <MSimilarityPatientSummary
                    :summary="summary"
                    :variant="variant"
                    :modality="modality"
                />
            </template>
            <template #comparison="{ summary, candidate }">
                <MSimilarityPatientSummary
                    :summary="summary"
                    :candidate="candidate"
                    variant="compare"
                />
            </template>
            <template #overview="{ overview, variant }">
                <MSimilarityOverview
                    :overview="overview"
                    :variant="variant"
                />
            </template>
        </DSimilarityWorkspace>
    </main>
</template>
