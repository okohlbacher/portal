<script lang="ts">
import { shortId } from '@dnpm-dip/kit';
import {
    DPseudonymDisclosure,
    DSimilarityEntryButton,
    getPatientDirectoryFrom,
    useToast,
} from '@dnpm-dip/vue';
import { usePermissionCheckState } from '@authup/client-web-kit';
import { PermissionName } from '../../../../domains';
import { 
    type PropType, 
    computed, 
    defineComponent,
    onMounted,
    resolveComponent, 
} from 'vue';
import { ref } from 'vue';
import { VCButton } from '@vuecs/button';
import { VCIcon } from '@vuecs/icon';
import { VCNavItems } from '@vuecs/navigation';
import type { NavigationItem } from '@vuecs/navigation';
import {
    createError, 
    navigateTo, 
    useNuxtApp,
    useRoute,
} from '#app';
import { injectHTTPClient } from '../../../../core/http-client';
import MPatientRecordSummary from '../../../../components/core/MPatientRecordSummary.vue';
import type { PatientRecord, QuerySession } from '../../../../domains';

export default defineComponent({
    components: {
        DPseudonymDisclosure,
        DSimilarityEntryButton,
        MPatientRecordSummary,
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
        const directoryFrom = getPatientDirectoryFrom(route.query.from, 'mtb');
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
                    `${window.location.origin}/mtb/patients/${encodeURIComponent(entity.value!.patient.id)}`,
                );
                toast.show('Link kopiert.');
            } catch {
                toast.show('Der Link konnte nicht kopiert werden.', { variant: 'danger' });
            }
        };

        const backLink = directoryFrom ?? `/mtb/query/${props.entity.id}/patients`;
        const backLabel = directoryFrom ? 'Zu den eigenen Fällen' : 'Zu den Patienten';
        const directorySuffix = directoryFrom ? `?from=${encodeURIComponent(directoryFrom)}` : '';

        const entity = ref<null | PatientRecord>(null);

        if (typeof route.params.patientId !== 'string') {
            await navigateTo({ path: `/mtb/query/${props.entity.id}` });

            throw createError({});
        }

        try {
            entity.value = await api.query.getPatientRecord(props.entity.id, route.params.patientId);
        } catch {
            await nuxtApp.runWithContext(() => navigateTo(directoryFrom ?? { path: `/mtb/query/${props.entity.id}/patients` }));

            throw createError({});
        }

        const navItems = computed<NavigationItem[]>(() => {
            const base = `/mtb/query/${props.entity.id}/patients/${encodeURIComponent(entity.value?.patient.id ?? '')}`;
            const items: NavigationItem[] = [
                {
                    name: 'Anamnese',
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
                {
                    name: 'Beschlüsse',
                    icon: 'fa6-solid:gavel',
                    url: `${base}/plans${directorySuffix}`,
                    activeMatch: `${base}/plans`,
                },
                {
                    name: 'Verlauf',
                    icon: 'fa6-solid:circle-arrow-up',
                    url: `${base}/follow-up${directorySuffix}`,
                    activeMatch: `${base}/follow-up`,
                },
            ];

            if (entity.value?.metadata) {
                items.push({
                    name: 'Metadaten',
                    icon: 'fa6-solid:shield-halved',
                    url: `${base}/metadata${directorySuffix}`,
                    activeMatch: `${base}/metadata`,
                });
            }

            return items;
        });

        return {
            canCopyLink,
            copyLink,
            backLink,
            backLabel,
            recordReturnTo: `/mtb/query/${props.entity.id}/patients/${encodeURIComponent(entity.value!.patient.id)}${directorySuffix}`,
            similarity: api.similarity,
            NuxtLink,
            navItems,
            record: entity.value,
            shortId,
        };
    },
});
</script>
<template>
    <main lang="de">
        <div class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span
                class="flex size-10 sm:size-12 shrink-0 items-center justify-center rounded-xl
                       bg-gradient-to-br from-primary-500 to-primary-700 text-xl text-on-primary shadow-md"
                aria-hidden="true"
            >
                <VCIcon name="fa6-solid:hospital-user" />
            </span>
            <div class="min-w-0 flex-1">
                <h1 class="mb-0 text-xl sm:text-2xl font-bold tracking-tight">
                    Patient <span
                        class="font-mono"
                        :title="`Pseudonym ${record.patient.id}`"
                    >{{ shortId(record.patient.id) }}</span>
                </h1>
                <MPatientRecordSummary :record="record" />
                <DPseudonymDisclosure :pseudonym="record.patient.id" />
            </div>
            <div class="flex basis-full flex-wrap items-center gap-2 sm:basis-auto sm:ms-auto">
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
                    use-case="MTB"
                    :to="`/mtb/similarity/${encodeURIComponent(record.patient.id)}`"
                    :return-to="recordReturnTo"
                    :managing-site="record.patient.managingSite"
                />
                <VCButton
                    :as="NuxtLink"
                    :to="backLink"
                    size="sm"
                    color="neutral"
                    variant="soft"
                >
                    <VCIcon name="fa6-solid:arrow-left" />
                    {{ backLabel }}
                </VCButton>
            </div>
        </div>

        <nav
            aria-label="Bereiche der Patientenakte"
            class="mb-3 overflow-x-auto"
        >
            <VCNavItems
                :data="navItems"
                variant="pills"
                class="flex-nowrap whitespace-nowrap"
            />
        </nav>

        <template v-if="record">
            <NuxtPage
                :entity="entity"
                :record="record"
            />
        </template>
    </main>
</template>
