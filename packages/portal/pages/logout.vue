<script lang="ts">
import { CLIENT_ADMIN_CONSOLE_NAME, REALM_MASTER_NAME } from '@authup/core-kit';
import {
    buildEndSessionURL,
    injectHTTPClient,
    injectStore,
} from '@authup/client-web-kit';
import { PageMetaKey, PageNavigationTopID, usePatientDirectoryStore } from '@dnpm-dip/vue';
import { onMounted } from 'vue';
import { defineNuxtComponent, useRuntimeConfig } from '#app';
import { definePageMeta, navigateTo } from '#imports';

export default defineNuxtComponent({
    setup() {
        definePageMeta({ [PageMetaKey.NAVIGATION_TOP_ID]: PageNavigationTopID.DEFAULT });

        const store = injectStore();
        const directoryStore = usePatientDirectoryStore();
        const apiClient = injectHTTPClient();
        const runtimeConfig = useRuntimeConfig();

        // Same client/realm as the login flow (pages/login/index.vue). The
        // portal origin must be covered by that client's post-logout redirect
        // allowlist, otherwise Authup stays on its own logout page.
        const clientId = runtimeConfig.public.authupClientId || CLIENT_ADMIN_CONSOLE_NAME;
        const realmId = runtimeConfig.public.authupRealmId || REALM_MASTER_NAME;

        onMounted(async () => {
            // Read before logout(): it clears the id token.
            const idTokenHint = store.idToken;

            directoryStore.reset();
            await store.logout();

            if (!idTokenHint) {
                await navigateTo({ path: '/login' });

                return;
            }

            // End the Authup browser session too (OIDC RP-initiated logout),
            // so the next login asks for credentials again.
            window.location.href = buildEndSessionURL({
                baseURL: apiClient.getBaseURL() as string,
                clientId,
                realmId,
                idTokenHint,
                postLogoutRedirectUri: new URL('/login', window.location.origin).href,
            });
        });
    },
});
</script>
<template>
    <div />
</template>
