<script setup lang="ts">
import { computed, ref, resolveComponent } from 'vue';
import { shortId } from '@dnpm-dip/kit';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import {
    DPatientCodeResolver,
    DSimilarityWorkspace,
    PageMetaKey,
    getPatientDirectoryFrom,
} from '@dnpm-dip/vue';
import { 
    definePageMeta, 
    navigateTo, 
    useHead, 
    useRoute, 
} from '#imports';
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
            return '/rd/patients';
        }
    }

    // A direct or shared link has no search to return to: offer the own cases instead.
    return '/rd/patients';
});
const patientId = computed(() => String(route.params.patientId));
// While a short code in the address is unresolved it is shown as typed, never hashed into another code.
const codeState = ref('pass');
const indexCode = computed(() => (codeState.value === 'pass' ? shortId(patientId.value) : patientId.value.trim().toUpperCase()));
const indexMissing = ref(false);
// An unresolved address names no patient: neither title, heading nor subtitle may claim an index patient (WCAG 2.4.2).
const missing = computed(() => codeState.value === 'miss' || (codeState.value === 'pass' && indexMissing.value));

useHead({ title: computed(() => (missing.value ? 'Patient nicht gefunden · RD' : undefined)) });

function similarityPath(pseudonym : string) {
    const query = new URLSearchParams();

    for (const [key, value] of Object.entries(route.query ?? {})) {
        if (typeof value === 'string') {
            query.set(key, value);
        }
    }

    const search = query.toString();

    return `/rd/similarity/${encodeURIComponent(pseudonym)}${search ? `?${search}` : ''}`;
}
const preset = computed(() => (typeof route.query?.profil === 'string' ? route.query.profil : undefined));
function updatePreset(id : string) {
    void navigateTo({ query: { ...route.query, profil: id.toLowerCase() } }, { replace: true });
}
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
// The record of the index patient, unless the page was opened from that record (then the back link leads there).
const indexRecord = computed(() => (codeState.value === 'pass' && !missing.value && backLabel.value !== 'Zum Patienten' ?
    `/rd/patients/${encodeURIComponent(patientId.value)}` : undefined));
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
                    {{ missing ? 'Patient nicht gefunden' : 'Ähnliche Patienten' }}
                </h1>
                <p
                    v-if="missing"
                    class="mb-0 text-sm break-words text-fg-muted"
                >
                    Ähnliche Patienten – kein Indexpatient<span class="max-sm:hidden"> · Seltene Erkrankungen</span>
                </p>
                <p
                    v-else
                    class="mb-0 text-sm break-words text-fg-muted"
                >
                    <span :title="codeState === 'pass' ? `Pseudonym ${patientId}` : undefined">Indexpatient <span
                        class="font-mono font-bold text-fg"
                    >{{ indexCode }}</span></span><span
                        class="max-sm:hidden"
                    > · Seltene Erkrankungen</span><template v-if="indexRecord">
                        · <NuxtLink
                            :to="indexRecord"
                            class="inline-block py-0.5 font-medium text-fg underline! underline-offset-2"
                        ><span class="max-sm:hidden">Indexpatient öffnen</span><span class="sm:hidden">Akte öffnen</span><span
                            class="sr-only"
                        > ({{ indexCode }})</span></NuxtLink>
                    </template>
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
        <DPatientCodeResolver
            use-case="rd"
            :patient-id="patientId"
            :to="similarityPath"
            @state="codeState = $event"
        >
            <DSimilarityWorkspace
                :api="api"
                use-case="RD"
                :patient-id="patientId"
                :preset="preset"
                @update:preset="updatePreset"
                @index-missing="indexMissing = $event"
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
                <template #overview="{ overview, variant, hitLabel }">
                    <RSimilarityOverview
                        :overview="overview"
                        :hit-label="hitLabel"
                        :variant="variant"
                    />
                </template>
            </DSimilarityWorkspace>
        </DPatientCodeResolver>
    </main>
</template>
