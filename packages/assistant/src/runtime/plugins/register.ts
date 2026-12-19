import { PageMetaKey } from '@dnpm-dip/vue';
import type { ModuleMeta } from '@dnpm-dip/vue';
import type { HookResult } from '@nuxt/schema';
import { defineNuxtPlugin, useRuntimeConfig } from '#imports';
import { PermissionName } from '../shared/constants';

declare module '#app' {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    interface RuntimeNuxtHooks {
        'register': (element: ModuleMeta) => HookResult
    }
}

export default defineNuxtPlugin({
    dependsOn: ['dnpm:register'],
    async setup(nuxt) {
        if (!useRuntimeConfig().public.assistantEnabled) {
            return;
        }

        await nuxt.callHook(
            'register',
            {
                name: 'Assistent',
                baseURL: '/assistant/',
                requireLoggedIn: true,
                navigationItems: [
                    {
                        name: 'Chat',
                        icon: 'fa6-solid:comments',
                        url: '',
                        meta: {
                            [PageMetaKey.REQUIRED_PERMISSIONS]: [
                                PermissionName.MTB_QUERY_SUBMIT,
                                PermissionName.RD_QUERY_SUBMIT,
                            ],
                        },
                    },
                ],
            },
        );
    },
});
