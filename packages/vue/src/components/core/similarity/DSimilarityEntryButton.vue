<script setup lang="ts">
import type { ISimilarityAPI, UseCase } from '@dnpm-dip/http-kit';
import { computed, onMounted, resolveComponent } from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { useSimilarityWorkspaceStore } from '../../../stores/similarity-workspace';
import { injectHTTPClient } from '../../../core';

const props = defineProps<{
    api : ISimilarityAPI,
    useCase : UseCase | Lowercase<UseCase>,
    to : string,
    returnTo? : string,
    managingSite? : string | { code : string } | null,
    size? : 'xs' | 'sm'
}>();
const store = useSimilarityWorkspaceStore();
const http = injectHTTPClient();
const NuxtLink = resolveComponent('NuxtLink');
const target = computed(() => props.returnTo ?
    `${props.to}?from=${encodeURIComponent(props.returnTo)}` : props.to);

onMounted(async () => {
    await Promise.all([store.ensureConfig(props.api, props.useCase), store.ensureLocalSite(http.site, props.useCase)]);
});
</script>
<template>
    <VCButton
        v-if="store.isEntryVisible(useCase, managingSite)"
        :as="NuxtLink"
        :to="target"
        color="neutral"
        variant="soft"
        :size="size ?? 'sm'"
    >
        <VCIcon
            name="fa6-solid:people-arrows"
            aria-hidden="true"
        />
        Ähnliche Patienten
    </VCButton>
</template>
