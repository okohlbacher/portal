<script setup lang="ts">
import { usePermissionCheckState } from '@authup/client-web-kit';
import { DPatientLink, PageMetaKey } from '@dnpm-dip/vue';
import { VCIcon } from '@vuecs/icon';
import { computed, ref } from 'vue';
import { definePageMeta, useHead, useRoute } from '#imports';
import { PermissionName } from '../../domains';

definePageMeta({
    [PageMetaKey.NAVIGATION_TOP_ID]: 'mtb',
    [PageMetaKey.NAVIGATION_SIDE_ID]: 'mtb-patients',
    [PageMetaKey.REQUIRED_LOGGED_IN]: true,
});

const { allowed: directoryRead, settled: directorySettled } = usePermissionCheckState({ name: PermissionName.PATIENT_DIRECTORY_READ });
const { allowed: recordRead, settled: recordSettled } = usePermissionCheckState({ name: PermissionName.PATIENT_RECORD_READ });
const route = useRoute();
const state = ref<string>('loading');
const missing = computed(() => state.value === 'miss');

// A failed lookup must not keep the neutral "Patient öffnen" title (WCAG 2.4.2).
useHead({ title: computed(() => (missing.value ? 'Patient nicht gefunden · MTB' : undefined)) });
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
                    {{ missing ? 'Patient nicht gefunden' : 'Eigene Fälle' }}
                </h1>
                <p class="mb-0 text-sm text-fg-muted">
                    Molekulares Tumorboard · eigener Standort
                </p>
            </div>
        </header>
        <DPatientLink
            v-if="directorySettled && recordSettled"
            use-case="mtb"
            :patient-id="typeof route.params.patientId === 'string' ? route.params.patientId : ''"
            :has-permission="directoryRead && recordRead"
            @state="state = $event"
        />
        <p
            v-else
            role="status"
            aria-busy="true"
        >
            Patient wird gesucht …
        </p>
    </main>
</template>
