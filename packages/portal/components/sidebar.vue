<script lang="ts">
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import type { NavigationResolverContext } from '@vuecs/navigation';
import { VCNavItems } from '@vuecs/navigation';
import { VCCountdown } from '@vuecs/countdown';
import { VCIcon } from '@vuecs/icon';
import { StoreAuthStatus, injectStore } from '@authup/client-web-kit';
import { defineNuxtComponent, useRoute } from '#app';
import { LayoutTopNavigationRegistryId, injectNavigation, resolveSidebarPath } from '../core';

export default defineNuxtComponent({
    components: {
        VCCountdown,
        VCIcon,
        VCNavItems,
    },
    setup() {
        const store = injectStore();
        const { status, accessTokenExpireDate: tokenExpireDate } = storeToRefs(store);

        const authenticated = computed(() => status.value === StoreAuthStatus.AUTHENTICATED);

        const tokenExpiresIn = computed(() => {
            if (!tokenExpireDate.value) {
                return 0;
            }

            return tokenExpireDate.value.getTime() - Date.now();
        });

        const route = useRoute();
        const sidePath = computed(() => resolveSidebarPath(route.path, route.query.from));

        const navigation = injectNavigation();
        const sideItems = (ctx: NavigationResolverContext) => {
            const activeTopName = ctx.registry(LayoutTopNavigationRegistryId)
                .activeTrail.value[0]?.name;

            return navigation.getSideItems(activeTopName);
        };
        const sideItemsWatch = [
            () => store.status,
            () => store.userId,
            () => store.permissionRevision,
        ];

        return {
            authenticated,
            tokenExpiresIn,
            sideItems,
            sideItemsWatch,
            sidePath,
        };
    },
});
</script>
<template>
    <div>
        <div class="page-sidebar">
            <VCNavItems
                class="sidebar-menu flex flex-col list-none"
                :data="sideItems"
                :watch="sideItemsWatch"
                :path="sidePath"
                variant="pills"
                orientation="vertical"
            />
            <div class="mt-auto">
                <div
                    v-if="authenticated"
                    class="font-light flex flex-col ms-3 me-3 mb-3 mt-auto text-sm"
                    style="color: var(--dnpm-chrome-fg-muted)"
                >
                    <span>
                        <VCCountdown :time="tokenExpiresIn">
                            <template #default="props">
                                <VCIcon
                                    name="fa6-solid:clock"
                                    class="pr-1"
                                    aria-hidden="true"
                                /> Die Sitzung erneuert sich in
                                <span
                                    class="text-success-800 dark:text-success-400"
                                >{{ props.minutes }} Minute(n), {{ props.seconds }} Sekunde(n)</span>.
                            </template>
                        </VCCountdown>
                    </span>
                </div>
            </div>
        </div>
    </div>
</template>
