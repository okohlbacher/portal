<script setup lang="ts">
import { usePermissionCheckState } from '@authup/client-web-kit';
import { DPatientDirectory, DSimilarityEntryButton, PageMetaKey } from '@dnpm-dip/vue';
import { VCIcon } from '@vuecs/icon';
import { definePageMeta } from '#imports';
import { injectHTTPClient } from '../../core/http-client';
import { PermissionName } from '../../domains';

definePageMeta({
    [PageMetaKey.NAVIGATION_TOP_ID]: 'mtb',
    [PageMetaKey.NAVIGATION_SIDE_ID]: 'mtb-patients',
    [PageMetaKey.REQUIRED_LOGGED_IN]: true,
});

const { allowed: directoryRead, settled: directorySettled } = usePermissionCheckState({ name: PermissionName.PATIENT_DIRECTORY_READ });
const { allowed: recordRead, settled: recordSettled } = usePermissionCheckState({ name: PermissionName.PATIENT_RECORD_READ });
const { similarity } = injectHTTPClient();
</script>
<template>
    <main lang="de">
        <header class="mb-4 flex items-center gap-2 sm:gap-4">
            <span
                class="flex size-10 sm:size-12 shrink-0 items-center justify-center rounded-xl
                       bg-gradient-to-br from-primary-500 to-primary-700 text-xl text-on-primary shadow-md"
            >
                <VCIcon name="fa6-solid:users" />
            </span>
            <div class="min-w-0">
                <h1 class="mb-0 text-xl sm:text-2xl font-bold tracking-tight">
                    Eigene Fälle
                </h1>
                <p class="mb-0 text-sm text-fg-muted">
                    Molekulares Tumorboard · eigener Standort
                </p>
            </div>
        </header>
        <DPatientDirectory
            v-if="directorySettled && recordSettled"
            use-case="mtb"
            :has-permission="directoryRead && recordRead"
        >
            <template #actions="{ match, returnTo }">
                <DSimilarityEntryButton
                    :api="similarity"
                    use-case="MTB"
                    :to="`/mtb/similarity/${encodeURIComponent(match.id)}`"
                    :return-to="returnTo"
                    :managing-site="match.managingSite"
                    size="sm"
                />
            </template>
        </DPatientDirectory>
    </main>
</template>
