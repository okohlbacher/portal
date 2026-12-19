<script lang="ts">
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import type { NavigationResolverContext } from '@vuecs/navigation';
import { VCNavItems } from '@vuecs/navigation';
import { VCCountdown } from '@vuecs/countdown';
import { VCIcon } from '@vuecs/icon';
import { StoreAuthStatus, injectStore } from '@authup/client-web-kit';
import { defineNuxtComponent } from '#app';
import { useRoute } from '#imports';
import {
    LayoutDrawerNavigationRegistryId,
    LayoutTopNavigationRegistryId,
    injectNavigation,
    isAdminPath,
    resolveSidebarPath,
    useNavigationWatch,
} from '../core';
import PageRealmSwitcher from './realm-switcher.vue';
import PageSessionRow from './session-row.vue';

export default defineNuxtComponent({
    components: {
        PageRealmSwitcher,
        PageSessionRow,
        VCCountdown,
        VCIcon,
        VCNavItems,
    },
    props: {
        drawer: {
            type: Boolean,
            default: false,
        },
    },
    setup(props) {
        const store = injectStore();
        const {
            status,
            accessTokenExpireDate: tokenExpireDate,
            realmManagement,
        } = storeToRefs(store);

        const authenticated = computed(() => status.value === StoreAuthStatus.AUTHENTICATED);

        const tokenExpiresIn = computed(() => {
            if (!tokenExpireDate.value) {
                return 0;
            }

            return tokenExpireDate.value.getTime() - Date.now();
        });

        const navigation = injectNavigation();
        const registryId = props.drawer ?
            LayoutDrawerNavigationRegistryId :
            LayoutTopNavigationRegistryId;
        const sideItems = (ctx: NavigationResolverContext) => {
            const activeTopName = ctx.registry(registryId)
                .activeTrail.value[0]?.name;

            return navigation.getSideItems(activeTopName);
        };
        const sideItemsWatch = useNavigationWatch();

        const route = useRoute();
        const sidePath = computed(() => resolveSidebarPath(route.path, route.query.from));
        const managesRealm = computed(() => !!realmManagement.value && isAdminPath(route.path));

        return {
            authenticated,
            managesRealm,
            tokenExpiresIn,
            sideItems,
            sideItemsWatch,
            sidePath,
        };
    },
});
</script>
<template>
    <div :class="{ 'page-sidebar-column': !drawer }">
        <div :class="drawer ? 'page-sidebar-drawer' : 'page-sidebar'">
            <div class="sidebar-body">
                <slot name="top" />
                <VCNavItems
                    class="sidebar-menu flex flex-col list-none"
                    :data="sideItems"
                    :watch="sideItemsWatch"
                    :path="sidePath"
                    variant="pills"
                    orientation="vertical"
                />
                <div
                    v-if="authenticated && tokenExpiresIn > 0"
                    class="sidebar-countdown"
                >
                    <VCCountdown :time="tokenExpiresIn">
                        <template #default="props">
                            <VCIcon
                                name="fa6-solid:clock"
                                class="pr-1"
                            /> Die Sitzung erneuert sich in
                            <span class="text-success-800 dark:text-success-400">{{ props.minutes }} Minute(n), {{ props.seconds }} Sekunde(n)</span>.
                        </template>
                    </VCCountdown>
                </div>
            </div>
            <slot name="bottom" />
            <PageRealmSwitcher v-if="managesRealm" />
            <PageSessionRow />
        </div>
    </div>
</template>
