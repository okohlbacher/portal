<script lang="ts">
import {
    PageMetaKey,
    QueryEventBusEventName,
    getPatientDirectoryFrom,
    injectQueryEventBus,
    useQuerySessionStore,
    useToast,
} from '@dnpm-dip/vue';
import {
    defineComponent, 
    onMounted, 
    onUnmounted, 
    ref,
} from 'vue';
import {
    definePageMeta,
    navigateTo,
    useNuxtApp,
    useRoute,
} from '#imports';
import { injectHTTPClient } from '../../core/http-client';
import type { QuerySession } from '../../domains';

export default defineComponent({
    async setup() {
        definePageMeta({
            [PageMetaKey.NAVIGATION_TOP_ID]: 'mtb',
            [PageMetaKey.NAVIGATION_SIDE_ID]: 'mtb-search',
        });

        const api = injectHTTPClient();
        const nuxtApp = useNuxtApp();
        const route = useRoute();
        const toast = useToast();
        const sessionStore = useQuerySessionStore();
        const evenBus = injectQueryEventBus();

        const entity = ref<null | QuerySession>(null);

        const filtersCommitedUnsubscribeFn = evenBus.on(
            QueryEventBusEventName.FILTERS_COMMITED,
            () => {
                toast.show('Die Filterkriterien wurden aktualisiert.', { variant: 'dark' });
            },
        );

        onMounted(() => {
            if (!entity.value) {
                return;
            }

            sessionStore.setUseCase('mtb');
            sessionStore.track(entity.value);
        });

        onUnmounted(() => {
            sessionStore.setUseCase(null);
            sessionStore.unTrack();

            filtersCommitedUnsubscribeFn();
        });

        if (typeof route.params.id !== 'string') {
            await navigateTo({ path: '/mtb/' });
        } else {
            try {
                entity.value = await api.query.getOne(route.params.id);
            } catch {
                const directoryFrom = getPatientDirectoryFrom(route.query.from, 'mtb');
                const path = directoryFrom && typeof route.params.patientId === 'string' ?
                    `/mtb/patients/${encodeURIComponent(route.params.patientId)}` :
                    '/mtb/';

                await nuxtApp.runWithContext(() => (path === '/mtb/' ?
                    navigateTo({ path }) :
                    navigateTo({ path }, { replace: true })));
            }
        }

        const handleUpdated = (data: QuerySession) => {
            if (!entity.value) {
                return;
            }

            entity.value = { ...entity.value, ...data };
        };

        const handleFailed = (e: Error) => {
            toast.showError(e);
        };

        return {
            entity,
            handleUpdated,
            handleFailed,
        };
    },
});
</script>
<template>
    <div>
        <template v-if="entity">
            <NuxtPage
                :entity="entity"
                @updated="handleUpdated"
                @failed="handleFailed"
            />
        </template>
    </div>
</template>
