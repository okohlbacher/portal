// https://nuxt.com/docs/api/configuration/nuxt-config
import type { ModuleOptions } from '@authup/client-web-nuxt';
import { CLIENT_ADMIN_CONSOLE_NAME, REALM_MASTER_NAME } from '@authup/core-kit';
import path from 'node:path';
import { NuxtIconBundle } from '@nuxt/icon/vite';
import tailwindcss from '@tailwindcss/vite';
import { z } from 'zod';

const repositoryRoot = path.join(__dirname, '..', '..');

export default defineNuxtConfig({
    vite: {
        plugins: [
            tailwindcss(),
            // Bundle only the Font Awesome icons this UI actually renders.
            // Registering the full `fa6-solid` + `fa6-brands` collections used
            // to ship ~429 KB gzip on every page load for ~290 icons in use.
            // The virtual register module below feeds `addIcon` from
            // `@iconify/vue` — the very store `<VCIcon>` resolves against — so
            // no component changes are needed.
            //
            // The glob list is load-bearing and fails *silently*: a path that
            // stops matching yields an empty icon slot in the browser, never a
            // build error. Scanning must therefore cover every place an icon
            // name can be written:
            //  - the portal's own template tree,
            //  - `src/` of every sibling package — `admin`, `mtb` and `rd`
            //    are registered from `../<name>/src/module`, and `kit`,
            //    `http-kit`, `vue` and `nuxt-kit` are aliased to
            //    `../<name>/src`, so the sources (not the dists) are what
            //    the portal builds,
            //  - `@authup/client-web-components`, whose components and
            //    identity-provider preset tables carry icon names,
            //  - `@vuecs/icons-font-awesome`, whose preset supplies the vuecs
            //    behavioral defaults (pagination arrows, submit button, alert,
            //    collapse chevrons). Those names exist in no repo source file.
            // `.ts` must be listed explicitly — the plugin scans
            // `.vue`/`.jsx`/`.tsx` by default, while nav item tables and preset
            // maps are plain TS modules.
            NuxtIconBundle({
                cwd: repositoryRoot,
                scan: {
                    globInclude: [
                        'packages/portal/{app,error}.vue',
                        'packages/portal/{components,config,core,layouts,middleware,pages,plugins,stores}/**/*.{vue,ts}',
                        'packages/{admin,assistant,http-kit,kit,mtb,nuxt-kit,rd,theme,vue}/src/**/*.{vue,ts}',

                        'node_modules/@authup/client-web-components/dist/**/*.mjs',
                        'node_modules/@vuecs/icons-font-awesome/dist/*.mjs',
                    ],
                    // The default excludes `node_modules` and `dist`, which
                    // would drop the two paths above.
                    globExclude: [],
                },
            }),
        ],
    },

    modules: [
        [
            '@authup/client-web-nuxt',
            {
                apiURLRuntimeKey: 'authupUrl',
                cookieDomainRuntimeKey: 'cookieDomain',
                // COOKIE_DOMAIN may widen the session cookies to a parent domain
                // shared with other authup clients; the prefix keeps them apart.
                cookiePrefix: 'dnpm_',
            } satisfies ModuleOptions,
        ],
        '../admin/src/module',
        '../assistant/src/module',
        '../mtb/src/module',
        '../rd/src/module',
        '@vuecs/nuxt',
    ],

    vuecs: {
        injectTokens: false,
        themes: [],
        colorMode: { value: 'system' },
        colorPalette: false,
        // The UI is German only (plugins/vuecs.ts): pin the resolved locale,
        // so neither a browser preference nor a `vc-locale` cookie can emit
        // another language in `<html lang>`.
        locale: {
            supported: ['de'],
            fallback: 'de',
        },
    },

    // `nuxt dev` reports type errors in the overlay; production builds keep
    // the separate `nuxt typecheck` step of the build script instead.
    typescript: { typeCheck: 'dev' },

    experimental: {
        scanPageMeta: false,
        // Pages are only added at build time (`pages:extend`), never via
        // `router.addRoute()` at runtime.
        staticRoutes: true,
    },

    // The OAuth2 callback must render client-side only: the authorization-code
    // exchange needs the PKCE `code_verifier` held in sessionStorage, so running
    // it during SSR would exchange without a verifier and burn the single-use
    // code before the client can retry. Mirrors PrivateAIM/hub + authup/authup.
    routeRules: { '/login/callback': { ssr: false } },

    css: [
        // App-local Tailwind v4 entry — `@import`s @dnpm-dip/theme
        // (which transitively pulls in @authup/client-web-components-theme +
        // tailwindcss + @vuecs/design + @vuecs/theme-tailwind + every
        // migrated chrome stylesheet) and adds `@source` scopes for this
        // app's template tree + the four sibling module packages +
        // nested vuecs deps. The theme package absorbed all the former
        // local assets/css/* project stylesheets.
        '@/assets/css/tailwind.css',
        '@dnpm-dip/vue/../dist/index.css',
        // Self-hosted webfonts — the theme's font stacks (Nunito body,
        // Asap headings) were declared but no @font-face ever shipped;
        // without these the UI silently falls back to the browser
        // default sans.
        '@fontsource/nunito/300.css',
        '@fontsource/nunito/400.css',
        '@fontsource/nunito/600.css',
        '@fontsource/nunito/700.css',
        '@fontsource/asap/700.css',
    ],

    alias: {
        '@dnpm-dip/kit': path.join(__dirname, '..', 'kit', 'src'),
        '@dnpm-dip/http-kit': path.join(__dirname, '..', 'http-kit', 'src'),
        '@dnpm-dip/vue': path.join(__dirname, '..', 'vue', 'src'),
        '@dnpm-dip/nuxt-kit': path.join(__dirname, '..', 'nuxt-kit', 'src'),
    },

    // Each value is a schema: NUXT_* env vars are validated and coerced at
    // server start, the build-time env (API_URL, AUTHUP_URL, ...) only
    // supplies the default.
    runtimeConfig: {
        apiUrl: z.string().default(process.env.API_URL || ''),
        authupUrl: z.string().default(process.env.AUTHUP_URL || ''),
        // Server-only settings of the assistant (NUXT_ASSISTANT_*); never under `public`.
        assistant: {
            provider: z.enum(['codex-cli', 'claude-cli', 'openai', 'fake']).default('codex-cli'),
            profile: z.enum(['demo', 'local']).default('local'),
            // Allows the care mode in the `demo` profile (NUXT_ASSISTANT_CARE_MODE_DEMO). Only for a DIP with
            // synthetic data: the demo profile may send single records to an external model.
            careModeDemo: z.boolean().default(process.env.ASSISTANT_CARE_MODE_DEMO === 'true'),
            model: z.string().default(''),
            effort: z.string().default('medium'),
            endpoint: z.string().default(''),
            apiKey: z.string().default(''),
            allowedHosts: z.string().default(''),
            codexBin: z.string().default('codex'),
            codexHome: z.string().default(''),
            claudeBin: z.string().default('claude'),
            auditFile: z.string().default(''),
            maxSteps: z.number().default(8),
            stepTimeoutMs: z.number().default(90000),
            dipTimeoutMs: z.number().default(30000),
            rateLimitPerMinute: z.number().default(10),
        },
        public: {
            version: z.string().default(process.env.npm_package_version || ''),
            apiUrl: z.string().default(process.env.API_URL || 'https://dnpm-dip.net/api/'),
            authupUrl: z.string().default(process.env.AUTHUP_URL || 'https://dnpm-dip.net/auth/'),
            // OAuth2 client used for the authorization-code (PKCE) login flow.
            // Defaults to Authup's built-in "admin-console" system client;
            // override per deployment (deployments on Authup
            // <= v1.0.0-beta.58 set AUTHUP_CLIENT_ID=web). The portal origin
            // must be listed in Authup's TRUSTED_ORIGINS so the redirect to
            // `<portal-origin>/login/callback` is allowed.
            authupClientId: z.string().default(process.env.AUTHUP_CLIENT_ID || CLIENT_ADMIN_CONSOLE_NAME),
            // Realm hint for resolving a name-identified client on `/authorize`
            // (Authup requires it). Accepts a realm UUID or name.
            authupRealmId: z.string().default(process.env.AUTHUP_REALM_ID || REALM_MASTER_NAME),
            // Self-service account console (profile, password, authenticators,
            // sessions, applications), served under `/console/account` on the
            // IdP origin as of v1.0.0-beta.64. The portal has no settings area
            // of its own and links here instead. Empty falls back to
            // `<authupUrl>/console/account` at the call site; override per deployment
            // (NUXT_PUBLIC_ACCOUNT_URL at container runtime).
            accountUrl: z.string().default(process.env.ACCOUNT_URL || ''),
            cookieDomain: z.string().default(process.env.COOKIE_DOMAIN || ''),
            // Shows the assistant (page, navigation, server routes). Off unless set.
            assistantEnabled: z.boolean().default(process.env.ASSISTANT_ENABLED === 'true'),
            // Offers the assistant's care mode (single patients of this site, behind the record and directory permissions).
            // Needs the `local` profile, or the `demo` profile with NUXT_ASSISTANT_CARE_MODE_DEMO=true (synthetic data only).
            assistantCareMode: z.boolean().default(process.env.ASSISTANT_CARE_MODE === 'true'),
        },
    },

    compatibilityDate: '2025-01-09',
});
