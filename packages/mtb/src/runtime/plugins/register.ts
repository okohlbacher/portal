/*
 * Copyright (c) 2024.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ModuleType, PageMetaKey } from '@dnpm-dip/vue';
import type { ModuleMeta } from '@dnpm-dip/vue';
import type { HookResult } from '@nuxt/schema';
import { defineNuxtPlugin } from '#imports';
import { PermissionName } from '../domains';

declare module '#app' {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    interface RuntimeNuxtHooks {
        'register': (element: ModuleMeta) => HookResult
    }
}

export default defineNuxtPlugin({
    dependsOn: ['dnpm:register'],
    async setup(nuxt) {
        await nuxt.callHook(
            'register',
            {
                type: ModuleType.USE_CASE,
                name: 'MTB',
                baseURL: '/mtb/',
                requireLoggedIn: true,
                navigationItems: [
                    {
                        name: 'Suche',
                        icon: 'fa6-solid:magnifying-glass',
                        url: '',
                        meta: {
                            [PageMetaKey.REQUIRED_PERMISSIONS]: [
                                PermissionName.QUERY_SUBMIT,
                            ],
                        },
                    },
                    {
                        name: 'Eigene Fälle',
                        icon: 'fa6-solid:users',
                        url: 'patients',
                        activeMatch: '/mtb/patients',
                        meta: {
                            [PageMetaKey.REQUIRED_PERMISSIONS]: [
                                PermissionName.PATIENT_DIRECTORY_READ,
                            ],
                        },
                    },
                    {
                        name: 'Validierungsmeldungen',
                        icon: 'fa6-solid:shield',
                        url: 'validation',
                        meta: {
                            [PageMetaKey.REQUIRED_PERMISSIONS]: [
                                PermissionName.VALIDATION_INFO_READ,
                                PermissionName.VALIDATION_REPORT_READ,
                                PermissionName.VALIDATION_PATIENT_RECORD_READ,
                            ],
                        },
                    },
                ],
            },
        );
    },
});
