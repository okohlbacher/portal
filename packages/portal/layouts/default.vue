<script lang="ts">

import { VCAlertDialogProvider, VCToastProvider, VCToaster } from '@vuecs/overlays';
import PageHeader from '../components/header.vue';
import PageNavigationDrawer from '../components/navigation-drawer.vue';
import PageRealmNotice from '../components/realm-notice.vue';
import PageSidebar from '../components/sidebar.vue';
import PageFooter from '../components/footer.vue';
import { defineNuxtComponent } from '#app';
import { ref } from '#imports';

export default defineNuxtComponent({
    components: {
        VCAlertDialogProvider,
        VCToastProvider,
        VCToaster,
        PageHeader,
        PageNavigationDrawer,
        PageRealmNotice,
        PageSidebar,
        PageFooter,
    },
    setup() {
        const navigationOpen = ref(false);

        return { navigationOpen };
    },
});
</script>

<template>
    <VCToastProvider label="Benachrichtigung">
        <div id="app">
            <PageHeader
                :navigation-open="navigationOpen"
                @open-navigation="navigationOpen = true"
            />
            <PageNavigationDrawer v-model:open="navigationOpen" />
            <div class="page-wrapper">
                <PageSidebar />
                <div class="page-content">
                    <PageRealmNotice />
                    <slot />
                </div>
            </div>
            <VCToaster
                position="top-center"
                label="Benachrichtigungen ({hotkey})"
            />
            <VCAlertDialogProvider />
            <PageFooter />
        </div>
    </VCToastProvider>
</template>
