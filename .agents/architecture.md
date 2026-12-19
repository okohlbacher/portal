# Architecture

## Overview

The DNPM:DIP Portal follows a modular Nuxt 4 architecture where the main application (`portal`) acts as a shell that loads domain-specific feature modules (`admin`, `mtb`, `rd`) at build time. Framework-free shared logic lives in `kit`; the HTTP client and domain models live in `http-kit`; shared Vue components, stores and composables live in `vue`; Nuxt module-registration helpers live in `nuxt-kit`; the Tailwind/vuecs theme lives in `theme`.

## Layered Architecture

```
┌─────────────────────────────────────────────┐
│  Portal (Nuxt App Shell)                     │
│  Routes, layouts, plugins, middleware         │
├─────────────┬─────────────┬──────────────────┤
│  admin      │  mtb        │  rd              │
│  (module)   │  (module)   │  (module)        │
├─────────────┴─────────────┴──────────────────┤
│  vue (shared Vue library)                     │
│  Components, composables, stores, DI          │
├───────────────────────────────────────────────┤
│  http-kit (HTTP client, domain models, I*API)  │
├───────────────┬────────────────┬───────────────┤
│  kit (utils)  │  nuxt-kit      │  theme        │
│               │  (registration)│  (Tailwind)   │
└───────────────┴────────────────┴───────────────┘
```

### 1. Portal — App Shell

- Nuxt 4 application providing the overall page structure
- Registers feature modules via plugins (`packages/portal/plugins/`)
- Handles authentication via Authup integration
- Provides global layouts, navigation (header, sidebar, footer)
- Manages runtime configuration (API URL, Auth URL, Cookie domain)

### 2. Feature Modules — Domain-Specific UI

Each module (`admin`, `mtb`, `rd`) is a Nuxt module that auto-installs into the portal:
- Registers its own pages and components at runtime
- Uses the `nuxt-kit` package to register navigation items and routes
- Depends on `vue` for shared components, composables and stores, and on `http-kit` for domain models and the HTTP client

### 3. http-kit — HTTP Client & Domain Models

Framework-free (no Vue — see [conventions.md](conventions.md#package-boundaries)). Contains:
- **Client**: `HTTPClient`, wrapping `hapic`, plus its errors and module helpers
- **Domains**: TypeScript types, `I*API` interfaces and domain models for medical entities (patients, queries, sites, coding systems, code systems, value sets, prepared queries, etc.)
- **Resource helpers**: shared collection/record response-shape utilities
- **Testing**: a `./testing` export — `createFakeClient`, `fakeResponse`, `matchRoute` (see [testing.md](testing.md))

### 4. vue — Shared Vue Library

Contains:
- **Components**: Reusable Vue components for rendering domain entities
- **Composables**: Vue 3 composition API hooks for common logic
- **Stores**: Pinia stores for state management (query filters, query sessions, similarity workspace)
- **Core**: HTTP client dependency injection (inject/provide), error handling, layout and resource helpers
- **Services**: app-level services such as the query event bus
- **Testing**: a `./testing` export — the `mountComponent` mount harness (see [testing.md](testing.md))

### 5. kit — Framework-Free Utilities

Small utilities (color conversion, debouncing, URL query helpers, object/type guards, ...) with no Vue, Pinia or Nuxt dependency. Consumed by `http-kit`, `vue` and the feature modules.

### 6. nuxt-kit — Module Registration

Provides helper functions and types for feature modules to register themselves into the portal (navigation items, routes, module metadata).

## State Management

- **Pinia** is used for global state management
- Key stores: query-filter store, query-session store, similarity-workspace store, modules store
- Stores are defined in `vue` and `portal` packages

## Authentication

- **Authup** framework handles authentication and session management
- OAuth/OIDC support
- HTTP client (`hapic`) is configured with Authup tokens
- **Logout ends the Authup session too.** `packages/portal/pages/logout.vue`
  reads `store.idToken`, calls `store.logout()` (which clears it), then
  redirects to `buildEndSessionURL(...)` with `post_logout_redirect_uri =
  <portal-origin>/login`. The page must not carry `REQUIRED_LOGGED_OUT`: the
  routing interceptor would log out first and the id token hint would be gone.
  The portal origin must be in the OAuth2 client's post-logout redirect allowlist.
- **Permission checks name a definition's owner.** Since authup beta.72 a bare
  name resolves the *global* definition only. The dnpm-dip permissions
  (`mtb_*`, `rd_*`, `connection_report_read`) exist as master-realm rows on
  older deployments and as global rows once provisioned against beta.72.
  `packages/portal/plugins/permission.ts` therefore wraps
  `store.permissionEvaluator` so that an owner-less check accepts the global
  definition, or else the one the session realm owns. Route meta, navigation
  items, `ModuleMetaCard` and `usePermissionCheck` all go through that
  evaluator, so keep writing bare names. Pass an explicit `realmId`/`clientId`
  only to pin a different owner.

## Admin Section

- The list pages (`packages/admin/src/runtime/pages/*/index/index.vue`) render
  Authup's `AUsersView`, `ARolesView`, `AClientsView` and `AIdentityProvidersView`.
  `packages/portal/plugins/data-view.ts` gives them a route store, so filters,
  sorting and page live in the URL.
- `ASectionHeader` (admin) carries the title and Authup's `AContentAction`: "add" on
  the list, "back" on the form. There is no sidebar inside the content area.
- Record pages (`*/[id]/index.vue`) mirror Authup's console: `ARecordSummary` cards on
  top (Authup exports the loaders, not the card), then the form at full width. Tabs
  are grouped like there (overview, access, security, activity) by `ARecordNav`; a page
  lists its `RecordView`s with their permissions, and the path prefix (`access/roles`)
  picks the group. The password has its own section
  and dialog below the user form, because "Aktualisieren" never saves it.
- **The managed realm** (`store.realmManagement`) is what the admin lists and the
  create forms use. It is switched in `components/realm-switcher.vue` at the foot of
  the sidebar, shown below `/admin` only. Switch through `useManagedRealmSwitch` (it
  leaves a record page, whose record belongs to the previous realm), not through the
  store directly. `components/realm-notice.vue` says when it
  is not the user's own.
- The create pages key their form by the managed realm, because Authup's forms read it
  only once. `provideManagedRealmCreate` (admin) puts it into new clients and identity
  providers, whose forms do not send it. It uses Vue's `provide`: Authup's
  `provideHTTPClient` ignores a second client.
- Below 768px `components/navigation-drawer.vue` replaces header navigation and
  sidebar. It renders the top navigation under its own registry id
  (`LayoutDrawerNavigationRegistryId`); under the header's id the two evict each other.

## API Communication

- HTTP client via `hapic` library
- REST API endpoints at configurable base URL
- Runtime configuration via environment variables:
  - `API_URL` (default: `https://dnpm-dip.net/api/`)
  - `AUTHUP_URL` (default: `https://dnpm-dip.net/auth/`)
  - `COOKIE_DOMAIN`
- `runtimeConfig` values in `packages/portal/nuxt.config.ts` are zod schemas
  (Nuxt 4.7 validated runtime config): `NUXT_*` env overrides are checked and
  coerced at server start, and the values are typed `string` (no casts).
- `experimental.staticRoutes` is on: the route table is fixed after build, so
  `router.addRoute`/`removeRoute` throw. Feature modules register pages only at
  build time (`pages:extend` via `nuxt-kit`); keep it that way.
- Every request through the base HTTP client has a 30 s deadline
  (`timeout` in `packages/portal/plugins/kit.ts`); a timeout renders a German
  message. `getClientErrorMessage` (`packages/vue/src/core/error/message.ts`) maps
  timeouts, network failures and redirects for `renderError` and `useToast().showError`.
- The client does not follow redirects (`redirect: 'manual'`) and strips query,
  fragment and credentials from errors (`redactClientError`). Domain APIs send
  through `BaseAPI.call(...)`, which rejects every non-2xx; `this.client.get(...)`
  would hand a 3xx back as data.

## UI Framework

- **Tailwind CSS v4** for styling, themed through `@dnpm-dip/theme` (`packages/theme`):
  composes `@authup/client-web-components-theme` (tailwindcss + `@vuecs/design` tokens +
  `@vuecs/theme-tailwind`), DNPM chrome/brand tokens, a Bootstrap-compat
  `@layer components` shim block, and the migrated chrome stylesheets.
  The portal consumes it via `packages/portal/assets/css/tailwind.css`,
  which also declares the `@source` scan scopes for the sibling packages.
- **vuecs** (`@vuecs/*`) component suite — forms, table, pagination, overlays
  (modal/toast), navigation (v4 registry model), placeholder, timeago, elements.
  Installed and themed in `packages/portal/plugins/vuecs.ts` (`app.use(vuecs, ...)`
  first, per-package installs after). Texts come from Authup's builders
  (`buildVuecsInstallOptions`, `buildAssignmentDefaults`, `buildFilterDefaults`).
  `@vuecs/tree` must stay installed there: Authup's path filter resolves `<VCTree>`
  globally and renders empty without it.

  **Overlay hosts are load-bearing and fail silently.** `useToast()` and
  `useAlertDialog()` only queue requests; a host component mounted once in the
  layout drains the queue. Without the host nothing errors — a toast never shows,
  and a confirm promise never settles, so the awaiting action simply does
  nothing. `packages/portal/layouts/default.vue` therefore mounts both
  `<VCToastProvider>`/`<VCToaster>` and `<VCAlertDialogProvider>`. The alert
  dialog host is required by `@authup/client-web-components`: every removal toggle
  (`AToggleButton` with `with-prompt`, e.g. `AUserRoleAssignment`),
  `AEntityDelete`, IdP role mappings and user authenticators confirm through it.
  A layout that renders these components must mount the same hosts.
- **Light/dark color mode** via `@vuecs/nuxt` (`useColorMode`, `.dark` class on
  `<html>`); chrome colors are `--dnpm-*` tokens that flip with the mode.
- **Icons** via `<VCIcon>` + Iconify (`fa6-solid` / `fa6-brands`). Only the
  icons the UI actually renders are shipped: `NuxtIconBundle` from
  `@nuxt/icon/vite` (configured in `packages/portal/nuxt.config.ts`) scans the
  sources for `fa6-*:*` literals and emits a virtual module that
  `packages/portal/plugins/vuecs.ts` pulls in via
  `import 'virtual:nuxt-icon-bundle/register'`. It registers through `addIcon`
  on the same `@iconify/vue` store `<VCIcon>` resolves against — components need
  no change.

  **The `scan.globInclude` list is load-bearing and fails silently.** A source
  tree or dependency that is not scanned yields an empty icon slot in the
  browser, never a build error — and an SSR-rendered page cannot prove
  otherwise, since `@iconify/vue` resolves client-side and emits empty `<svg>`
  shells either way. Extend the list whenever an icon name can appear somewhere
  new:
  - a new top-level directory under `packages/portal/`,
  - a new `@dnpm-dip/*` package (`kit`, `http-kit`, `vue`, `nuxt-kit`, `admin`,
    `mtb`, `rd`, `theme` — all of them are built from `src`, not `dist`),
  - a dependency that names icons — today `@authup/client-web-components` (components
    and identity-provider preset tables) and `@vuecs/icons-font-awesome` (the
    vuecs behavioral defaults: pagination arrows, submit button, alert,
    collapse chevrons — 11 names that exist in no repo source file).

  `.ts` is listed explicitly; the plugin's default covers `.vue`/`.jsx`/`.tsx`
  only, and nav item tables and preset maps are plain TS modules. Verify against
  the build log — `Nuxt Icon bundled N icons with X KB` — and cross-check `N`
  against `grep -rhoE "fa6-(solid|brands):[a-z0-9-]+" <scanned paths> | sort -u
  | wc -l`. A low `N` means a glob is wrong.
- **Forms & validation**: validup (`@validup/vue` + `@validup/zod`) with
  `@ilingo/vue` 6 translations (`packages/portal/plugins/ilingo.ts`).
- **Chart.js** for data visualization

## Build & Deployment

- **Nx** orchestrates monorepo builds with dependency-ordered execution and caching
- **tsdown** builds library packages (`kit`, `http-kit`, `vue`, `nuxt-kit`, `theme`)
- **Nuxt** builds the portal application
- **`nuxt-module-build` (mkdist)** builds the feature modules (`admin`, `mtb`, `rd`) —
  **and this is a second silent-failure hazard, the same class as the
  `NuxtIconBundle` glob above.** mkdist transpiles each source file in
  isolation; it does not resolve imports, so a module that does not exist
  still transpiles cleanly and the package's `build` script exits `0`. This
  was verified on this branch: `npm run build --workspace=packages/admin`
  returned `0` while `admin` still imported the deleted `@dnpm-dip/core`.
  These three packages' **test suites** — which actually load the module
  graph — are the real gate, not their `build` script. See
  [testing.md](testing.md) for how the tests are wired.
- **Docker** (Node 26 Alpine) for production deployment
- Container runs on port 3000
