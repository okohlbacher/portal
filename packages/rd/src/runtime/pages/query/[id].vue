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
import { injectHTTPClient } from '../../core';
import type { QuerySession } from '../../domains';

export default defineComponent({
    async setup() {
        definePageMeta({
            [PageMetaKey.NAVIGATION_TOP_ID]: 'rd',
            [PageMetaKey.NAVIGATION_SIDE_ID]: 'rd-search',
        });

        const api = injectHTTPClient();
        const nuxtApp = useNuxtApp();
        const route = useRoute();
        const toast = useToast();
        const store = useQuerySessionStore();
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

            store.setUseCase('rd');
            store.track(entity.value);
        });

        onUnmounted(() => {
            store.setUseCase(null);
            store.unTrack();

            filtersCommitedUnsubscribeFn();
        });

        if (typeof route.params.id !== 'string') {
            await navigateTo({ path: '/rd/' });
        } else {
            try {
                entity.value = await api.query.getOne(route.params.id);
            } catch {
                const directoryFrom = getPatientDirectoryFrom(route.query.from, 'rd');
                const path = directoryFrom && typeof route.params.patientId === 'string' ?
                    `/rd/patients/${encodeURIComponent(route.params.patientId)}` :
                    '/rd/';

                await nuxtApp.runWithContext(() => (path === '/rd/' ?
                    navigateTo({ path }) :
                    navigateTo({ path }, { replace: true })));
            }
        }

        const handleUpdated = (data: QuerySession) => {
            if (!entity.value) {
                return;
            }

            Object.assign(entity.value, data);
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
    <template v-if="entity">
        <NuxtPage
            :entity="entity"
            @updated="handleUpdated"
            @failed="handleFailed"
        />
    </template>
</template>
