<script lang="ts">
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import { VCNavItems } from '@vuecs/navigation';
import { VCIcon } from '@vuecs/icon';
import { StoreAuthStatus, injectStore } from '@authup/client-web-kit';
import { useColorMode } from '#imports';
import { defineNuxtComponent } from '#app';
import { LayoutTopNavigationRegistryId, injectNavigation, useAccountConsoleURL } from '../core';
import LogoSvg from './svg/LogoSvg.vue';

export default defineNuxtComponent({
    components: {
        LogoSvg, 
        VCNavItems, 
        VCIcon, 
    },
    setup() {
        const store = injectStore();
        const { status, user } = storeToRefs(store);

        const authenticated = computed(() => status.value === StoreAuthStatus.AUTHENTICATED);
        const userName = computed(() => user.value?.displayName || user.value?.name || '');

        const displayNav = ref(false);

        const toggleNav = () => {
            displayNav.value = !displayNav.value;
        };

        const navigation = injectNavigation();
        const topItems = () => navigation.getTopItems();
        const topItemsWatch = [
            () => store.status,
            () => store.userId,
            () => store.permissionRevision,
        ];

        const { isDark } = useColorMode();
        const toggleColorMode = () => {
            isDark.value = !isDark.value;
        };

        // Leaves the portal: self-service (profile, password, authenticators,
        // sessions, applications) lives in Authup's account console on the IdP
        // origin, so this is a plain anchor rather than a <NuxtLink>. It is the
        // only entry point — the sidebar carries no account entry, so the one
        // link that leaves for the IdP origin sits in one place.
        const accountURL = useAccountConsoleURL()();

        return {
            accountURL,
            authenticated,
            user,
            userName,
            toggleNav,
            displayNav,
            topItems,
            topItemsWatch,
            topRegistryId: LayoutTopNavigationRegistryId,
            isDark,
            toggleColorMode,
        };
    },
});
</script>
<template>
    <div>
        <header class="page-header fixed-top">
            <div class="header-title">
                <div class="toggle-box">
                    <button
                        type="button"
                        class="toggle-trigger"
                        aria-label="Navigation ein- und ausblenden"
                        aria-controls="page-navbar"
                        :aria-expanded="displayNav ? 'true' : 'false'"
                        @click="toggleNav"
                    >
                        <span class="icon-bar" />
                        <span class="icon-bar" />
                        <span class="icon-bar" />
                    </button>
                </div>
                <div class="logo">
                    <LogoSvg :height="30" />
                    <span>DIP</span>
                </div>
            </div>

            <nav class="page-navbar md:flex-nowrap md:justify-start">
                <!-- Responsive collapse (inlined from the retired .navbar-collapse shim):
                     mobile shows only when the hamburger sets displayNav; the static
                     md:flex media-query override keeps it visible on md+ regardless. -->
                <div
                    id="page-navbar"
                    class="navbar-content grow basis-full items-center md:flex"
                    :class="displayNav ? 'flex' : 'hidden'"
                >
                    <VCNavItems
                        class="flex flex-col list-none md:flex-row"
                        :data="topItems"
                        :watch="topItemsWatch"
                        registry
                        :registry-id="topRegistryId"
                    />

                    <ul class="flex flex-col list-none md:flex-row vc-nav-items navbar-gadgets">
                        <li class="vc-nav-item">
                            <button
                                type="button"
                                class="vc-nav-link"
                                :aria-label="isDark ? 'Hellmodus einschalten' : 'Dunkelmodus einschalten'"
                                :title="isDark ? 'Hellmodus einschalten' : 'Dunkelmodus einschalten'"
                                :aria-pressed="isDark ? 'true' : 'false'"
                                @click.prevent="toggleColorMode"
                            >
                                <VCIcon :name="isDark ? 'fa6-solid:sun' : 'fa6-solid:moon'" />
                            </button>
                        </li>
                        <template v-if="authenticated && user">
                            <li
                                v-if="userName"
                                class="vc-nav-item"
                            >
                                <span class="vc-nav-link">
                                    <span class="sr-only">Angemeldet als </span>{{ userName }}
                                </span>
                            </li>
                            <li
                                v-if="accountURL"
                                class="vc-nav-item"
                            >
                                <a
                                    :href="accountURL"
                                    class="vc-nav-link"
                                    aria-label="Konto"
                                    title="Konto"
                                >
                                    <VCIcon name="fa6-solid:user-gear" />
                                </a>
                            </li>
                            <li class="vc-nav-item">
                                <NuxtLink
                                    :to="'/logout'"
                                    class="vc-nav-link"
                                    aria-label="Abmelden"
                                    title="Abmelden"
                                >
                                    <VCIcon
                                        name="fa6-solid:power-off"
                                        aria-hidden="true"
                                    />
                                </NuxtLink>
                            </li>
                        </template>
                    </ul>
                </div>
            </nav>
        </header>
    </div>
</template>
