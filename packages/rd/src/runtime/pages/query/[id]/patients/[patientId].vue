<script lang="ts">
import { shortId } from '@dnpm-dip/kit';
import { 
    type PropType, 
    computed, 
    defineComponent,
    onMounted,
    resolveComponent, 
} from 'vue';
import { ref } from 'vue';
import { VCButton } from '@vuecs/button';
import { DSimilarityEntryButton, getPatientDirectoryFrom, useToast } from '@dnpm-dip/vue';
import { usePermissionCheckState } from '@authup/client-web-kit';
import { PermissionName } from '../../../../domains';
import { VCIcon } from '@vuecs/icon';
import { VCNavItems } from '@vuecs/navigation';
import type { NavigationItem } from '@vuecs/navigation';
import {
    createError, 
    navigateTo, 
    useNuxtApp,
    useRoute,
} from '#app';
import { injectHTTPClient } from '../../../../core';
import type { PatientRecord, QuerySession } from '../../../../domains';

export default defineComponent({
    components: {
        DSimilarityEntryButton,
        VCButton, 
        VCIcon, 
        VCNavItems, 
    },
    props: {
        entity: {
            type: Object as PropType<QuerySession>,
            required: true,
        },
    },

    async setup(props) {
        const nuxtApp = useNuxtApp();
        const NuxtLink = resolveComponent('NuxtLink');
        const api = injectHTTPClient();
        const route = useRoute();
        const directoryFrom = getPatientDirectoryFrom(route.query.from, 'rd');
        const { allowed: directoryRead } = usePermissionCheckState({ name: PermissionName.PATIENT_DIRECTORY_READ });
        const toast = useToast();
        const mounted = ref(false);

        onMounted(() => {
            mounted.value = true;
        });

        const canCopyLink = computed(() => mounted.value && directoryRead.value && !!directoryFrom && !!navigator.clipboard);
        const copyLink = async () => {
            try {
                await navigator.clipboard.writeText(
                    `${window.location.origin}/rd/patients/${encodeURIComponent(entity.value!.patient.id)}`,
                );
                toast.show('Link kopiert.');
            } catch {
                toast.show('Der Link konnte nicht kopiert werden.', { variant: 'danger' });
            }
        };

        const backLink = directoryFrom ?? `/rd/query/${props.entity.id}/patients`;
        const backLabel = directoryFrom ? 'Zu den eigenen Fällen' : 'Zu den Patienten';
        const directorySuffix = directoryFrom ? `?from=${encodeURIComponent(directoryFrom)}` : '';

        const entity = ref<PatientRecord | null>(null);

        if (typeof route.params.patientId !== 'string') {
            await navigateTo({ path: `/rd/query/${props.entity.id}` });

            throw createError({});
        }

        try {
            entity.value = await api.query.getPatientRecord(props.entity.id, route.params.patientId);
        } catch {
            await nuxtApp.runWithContext(() => navigateTo(directoryFrom ?? { path: `/rd/query/${props.entity.id}` }));

            throw createError({});
        }

        const navItems = computed<NavigationItem[]>(() => {
            const base = `/rd/query/${props.entity.id}/patients/${encodeURIComponent(entity.value?.patient.id ?? '')}`;

            return [
                {
                    name: 'Überblick', 
                    icon: 'fa6-solid:bars', 
                    url: `${base}${directorySuffix}`,
                    activeMatch: base,
                },
                {
                    name: 'Diagnostik', 
                    icon: 'fa6-solid:stethoscope', 
                    url: `${base}/diagnostics${directorySuffix}`,
                    activeMatch: `${base}/diagnostics`,
                },
            ];
        });

        return {
            canCopyLink,
            copyLink,
            backLink,
            backLabel,
            recordReturnTo: `/rd/query/${props.entity.id}/patients/${encodeURIComponent(entity.value!.patient.id)}${directorySuffix}`,
            similarity: api.similarity,
            NuxtLink,
            navItems,
            record: entity.value as PatientRecord,
            shortId,
        };
    },
});
</script>
<template>
    <div>
        <header class="mb-4 flex items-center gap-4">
            <span
                class="flex size-12 shrink-0 items-center justify-center rounded-xl
                       bg-gradient-to-br from-primary-500 to-primary-700 text-xl text-on-primary shadow-md"
            >
                <VCIcon name="fa6-solid:hospital-user" />
            </span>
            <div class="min-w-0">
                <h1 class="mb-0 text-2xl font-bold tracking-tight">
                    Patient
                </h1>
                <p
                    class="mb-0 truncate text-sm text-fg-muted"
                    :title="`Pseudonym ${record.patient.id}`"
                >
                    Kurzkennung <span class="font-mono font-bold text-fg">{{ shortId(record.patient.id) }}</span>
                </p>
            </div>
            <VCButton
                v-if="canCopyLink"
                size="sm"
                color="neutral"
                variant="ghost"
                aria-label="Link zu diesem Patienten kopieren"
                title="Link zu diesem Patienten kopieren"
                @click="copyLink"
            >
                <VCIcon name="fa6-solid:link" />
            </VCButton>
            <DSimilarityEntryButton
                :api="similarity"
                use-case="RD"
                :to="`/rd/similarity/${encodeURIComponent(record.patient.id)}`"
                :return-to="recordReturnTo"
                :managing-site="record.patient.managingSite"
            />
            <VCButton
                :as="NuxtLink"
                :to="backLink"
                size="sm"
                color="neutral"
                variant="soft"
                class="ms-auto"
            >
                <VCIcon name="fa6-solid:arrow-left" />
                {{ backLabel }}
            </VCButton>
        </header>

        <div class="mb-3">
            <VCNavItems
                :data="navItems"
                variant="pills"
            />
        </div>

        <template v-if="record">
            <NuxtPage
                :entity="entity"
                :record="record"
            />
        </template>
    </div>
</template>
