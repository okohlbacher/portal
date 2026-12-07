<script setup lang="ts">
import type { IQueryAPI, PatientDirectoryEntry } from '@dnpm-dip/http-kit';
import { VCButton } from '@vuecs/button';
import { VCAlert, VCEmptyState } from '@vuecs/elements';
import { VCFormInput } from '@vuecs/forms';
import { VCIcon } from '@vuecs/icon';
import { VCPagination } from '@vuecs/pagination';
import { VCPlaceholder } from '@vuecs/placeholder';
import { isClientError } from 'hapic';
import {
    computed,
    nextTick,
    onBeforeUnmount,
    onMounted,
    ref,
    watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { injectHTTPClient } from '../../../core';
import { usePatientDirectoryStore, useQuerySessionStore } from '../../../stores';
import DPatientDirectoryRow from './DPatientDirectoryRow.vue';
import DPatientDirectoryDenied from './DPatientDirectoryDenied.vue';

const props = withDefaults(defineProps<{
    useCase: string,
    api?: IQueryAPI,
    hasPermission?: boolean
}>(), { hasPermission: true });

defineSlots<{ actions?: (scope: { match: PatientDirectoryEntry, returnTo: string }) => unknown }>();

const http = injectHTTPClient();
const store = usePatientDirectoryStore();
const tracker = useQuerySessionStore();
const route = useRoute();
const routeName = route.name;
const router = useRouter();
const api = computed(() => props.api ?? http.query);
const sorts = ['id', '-id', 'age', '-age', 'mainDiagnosis', '-mainDiagnosis', 'lastBoardDecision', '-lastBoardDecision'];
const columns = computed(() => [
    {
        key: 'id',
        label: 'Pseudonym',
        sortable: true,
    },
    {
        key: 'age',
        label: 'Alter',
        sortable: true,
    },
    {
        key: 'gender',
        label: 'Geschlecht',
        sortable: false,
    },
    {
        key: 'vitalStatus',
        label: 'Vitalstatus',
        sortable: false,
    },
    {
        key: 'mainDiagnosis',
        label: props.useCase === 'rd' ? 'Diagnose' : 'Hauptdiagnose',
        sortable: true,
    },
    {
        key: 'lastBoardDecision',
        label: 'Letzter Beschluss',
        sortable: true,
    },
    {
        key: 'actions',
        label: 'Aktionen',
        sortable: false,
    },
]);
const page = computed(() => {
    const raw = route.query.page;
    const value = typeof raw === 'string' && /^[1-9]\d*$/.test(raw) ? Number(raw) : 1;

    return Number.isSafeInteger(value) ? value : 1;
});
const sort = computed(() => typeof route.query.sort === 'string' && sorts.includes(route.query.sort) ? route.query.sort : 'id');
const returnTo = computed(() => `/${props.useCase}/patients?page=${page.value}&sort=${sort.value}`);
const queryId = computed(() => store.sessions[props.useCase]?.queryId);
const denied = ref(false);
const noPermission = computed(() => !props.hasPermission || denied.value);
const empty = computed(() => store.sessions[props.useCase] === null);
const rows = ref<PatientDirectoryEntry[]>([]);
const total = ref(0);
const loading = ref(true);
const listError = ref(false);
const input = ref('');
const hits = ref<PatientDirectoryEntry[]>([]);
const hitCount = ref(0);
const hitText = computed(() => hitCount.value > 10 ? 'Mehr als 10 Treffer' : `${hits.value.length} Treffer`);
const miss = ref(false);
const searching = ref(false);
const lookupError = ref(false);
const tooLong = ref(false);
const panel = ref<HTMLElement>();
const hitBlock = ref<HTMLElement>();
const hitHeading = ref<HTMLElement>();
const inputId = `patient-directory-${props.useCase}`;
let lookupVersion = 0;
let listVersion = 0;
let disposed = false;
let reloadPending = false;

function focusInput(select = false) {
    const field = panel.value?.querySelector('input');

    field?.focus();

    if (select) {
        field?.select();
    }
}

function clearResult() {
    lookupVersion++;
    hits.value = [];
    hitCount.value = 0;
    miss.value = false;
    lookupError.value = false;
}
watch(input, clearResult, { flush: 'sync' });

function handleError(error: unknown) {
    if (isClientError(error) && error.response?.status === 403) {
        denied.value = true;
    }
}

function setPage(value: number, order = sort.value) {
    return router.replace({ path: `/${props.useCase}/patients`, query: { page: String(value), sort: order } });
}

async function load() {
    if (noPermission.value || disposed || route.name !== routeName) {
        return;
    }

    const version = ++listVersion;

    loading.value = true;
    listError.value = false;

    const requestedPage = page.value;
    const order = sort.value;

    try {
        const result = await store.getDirectory(props.useCase, {
            offset: (requestedPage - 1) * 50,
            limit: 50,
            sort: { [order.replace(/^-/, '')]: order.startsWith('-') ? 'desc' : 'asc' },
        }, api.value);

        if (version !== listVersion || disposed) {
            return;
        }

        total.value = result.size ?? result.entries.length;

        const lastPage = Math.max(1, Math.ceil(total.value / 50));

        if (requestedPage > lastPage) {
            await setPage(lastPage);
        } else {
            rows.value = result.entries;
        }
    } catch (error) {
        if (version === listVersion && !disposed) {
            handleError(error);
            listError.value = true;
        }
    } finally {
        if (version === listVersion) {
            loading.value = false;

            if (reloadPending && !disposed) {
                reloadPending = false;
                void load();
            }
        }
    }
}

watch([page, sort, () => props.useCase, () => props.hasPermission], () => {
    void load();
});
watch(queryId, (value, previous) => {
    if (previous && value && value !== previous) {
        if (loading.value) {
            reloadPending = true;
        } else {
            void load();
        }
    }
});

async function lookup() {
    if (!input.value.trim() || searching.value || noPermission.value) {
        return;
    }

    clearResult();

    const version = lookupVersion;
    const value = input.value.trim();

    if (value.length > 256) {
        tooLong.value = true;

        return;
    }

    searching.value = true;

    try {
        const result = await store.lookupPatient(props.useCase, value, api.value);

        if (version !== lookupVersion || disposed) {
            return;
        }

        hits.value = result.entries;
        hitCount.value = result.size ?? result.entries.length;
        miss.value = !hits.value.length;
        await nextTick();

        if (version !== lookupVersion || disposed) {
            return;
        }

        if (hits.value.length === 1 && hits.value[0]!.id.length === value.length) {
            hitBlock.value?.querySelector<HTMLElement>('a')?.focus();
        } else if (hits.value.length) {
            hitHeading.value?.focus();
        } else {
            focusInput(true);
        }
    } catch (error) {
        if (version === lookupVersion && !disposed) {
            handleError(error);
            lookupError.value = true;
        }
    } finally {
        searching.value = false;
    }
}

function recordURL(match: PatientDirectoryEntry) {
    return `/${props.useCase}/query/${queryId.value}/patients/${encodeURIComponent(match.id)}?from=${encodeURIComponent(returnTo.value)}`;
}

async function openPatient(event: MouseEvent, match: PatientDirectoryEntry) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) {
        return;
    }

    event.preventDefault();

    try {
        const session = await store.ensureSession(props.useCase, api.value);

        if (session && !disposed) {
            await router.push(recordURL(match));
        }
    } catch (error) {
        handleError(error);
        listError.value = true;
    }
}

function toggleSort(key: string) {
    void setPage(1, sort.value === key ? `-${key}` : key);
}

function ariaSort(key: string) {
    if (sort.value === key) {
        return 'ascending';
    }

    return sort.value === `-${key}` ? 'descending' : 'none';
}

function onPaste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text');

    if (text === undefined) {
        return;
    }

    event.preventDefault();

    const field = event.target as HTMLInputElement;
    const pasted = text.trim();
    const value = input.value.slice(0, field.selectionStart ?? 0) + pasted + input.value.slice(field.selectionEnd ?? input.value.length);

    tooLong.value = value.length > 256;
    input.value = value.slice(0, 256);
}

onMounted(() => {
    void load();
});
watch(panel, () => {
    if (window.matchMedia('(min-width: 768px)').matches) {
        focusInput();
    }
}, { once: true, flush: 'post' });
onBeforeUnmount(() => {
    disposed = true;
    clearResult();
    input.value = '';

    if (tracker.session?.id === queryId.value) {
        tracker.unTrack();
    }
});
</script>

<template>
    <div
        lang="de"
        class="contain-inline-size text-sm text-fg patient-directory"
    >
        <DPatientDirectoryDenied
            v-if="noPermission"
            :use-case="useCase"
        />
        <VCEmptyState v-else-if="empty">
            <template #icon>
                <VCIcon
                    name="fa6-solid:users"
                    aria-hidden="true"
                />
            </template>
            <h2 class="text-sm font-semibold">
                Keine Patienten im Suchmodul
            </h2>
            <p>Patienten erscheinen hier, sobald ihre Daten im Suchmodul dieses Standorts vorliegen.</p>
        </VCEmptyState>
        <template v-else>
            <section
                ref="panel"
                class="mb-3 rounded-md border border-border bg-bg"
                :aria-labelledby="`${inputId}-heading`"
            >
                <div class="px-3 py-2">
                    <h2
                        :id="`${inputId}-heading`"
                        class="section-label"
                    >
                        Patient über Pseudonym finden
                    </h2>
                    <form
                        role="search"
                        @submit.prevent="lookup"
                    >
                        <label
                            :for="inputId"
                            class="mb-1 block"
                        >Pseudonym</label>
                        <div class="flex flex-wrap gap-2">
                            <div class="flex min-w-0 flex-1 items-center gap-1">
                                <VCFormInput
                                    :id="inputId"
                                    v-model="input"
                                    class="min-w-0 flex-1 font-mono"
                                    placeholder="Pseudonym einfügen"
                                    :aria-describedby="`${inputId}-hint`"
                                    maxlength="256"
                                    autocomplete="off"
                                    autocapitalize="off"
                                    :spellcheck="false"
                                    @paste="onPaste"
                                    @input="tooLong = false"
                                />
                                <VCButton
                                    type="button"
                                    size="sm"
                                    color="neutral"
                                    variant="soft"
                                    aria-label="Eingabe löschen"
                                    @click="input = ''; tooLong = false; focusInput()"
                                >
                                    <VCIcon
                                        name="fa6-solid:xmark"
                                        aria-hidden="true"
                                    />
                                </VCButton>
                            </div>
                            <VCButton
                                type="submit"
                                size="sm"
                                color="primary"
                                class="w-full md:w-auto"
                                :disabled="!input.trim() || searching"
                            >
                                <VCIcon
                                    :name="searching ? 'fa6-solid:spinner' : 'fa6-solid:magnifying-glass'"
                                    :class="{ 'animate-spin': searching }"
                                    aria-hidden="true"
                                />
                                {{ searching ? 'Suchen …' : 'Suchen' }}
                            </VCButton>
                        </div>
                        <p
                            :id="`${inputId}-hint`"
                            class="mb-0 mt-2 text-xs text-fg-muted"
                        >
                            Das Pseudonym, das der Standort an DNPM:DIP übermittelt: vollständig oder mindestens seine ersten 8 Zeichen.
                            Nicht Name oder Patientennummer der Klinik. Groß- und Kleinschreibung spielen keine Rolle.
                        </p>
                        <p
                            v-if="tooLong"
                            role="status"
                            class="mb-0 mt-2 text-xs"
                        >
                            Ein Pseudonym hat höchstens 256 Zeichen.
                        </p>
                    </form>
                    <p
                        class="sr-only"
                        aria-live="polite"
                    >
                        {{ hits.length ? hitText : miss ? 'Kein Treffer' : '' }}
                    </p>
                    <p
                        v-if="miss"
                        class="mb-0 mt-2"
                    >
                        Kein Patient mit diesem Pseudonym im Suchmodul dieses Standorts.
                        <template v-if="input.trim().length < 8">
                            Für eine Suche nach dem Anfang eines Pseudonyms sind mindestens 8 Zeichen nötig.
                        </template>
                    </p>
                    <VCAlert
                        v-if="lookupError"
                        color="error"
                        variant="soft"
                        size="sm"
                        class="mt-2"
                    >
                        Die Suche konnte nicht ausgeführt werden.
                        <VCButton
                            type="button"
                            size="sm"
                            color="neutral"
                            variant="outline"
                            @click="lookup"
                        >
                            Erneut versuchen
                        </VCButton>
                    </VCAlert>
                </div>
                <div
                    v-if="hits.length"
                    ref="hitBlock"
                    class="border-t border-border py-2"
                >
                    <h2
                        ref="hitHeading"
                        tabindex="-1"
                        class="section-label px-3"
                    >
                        Treffer
                    </h2>
                    <p class="px-3">
                        {{ hitCount > 10 ? 'Mehr als 10 Treffer. Die ersten 10 werden angezeigt; weitere Zeichen grenzen die Suche ein.' : hitText }}
                    </p>
                    <div
                        role="table"
                        aria-label="Treffer"
                        class="xl:grid
                            xl:grid-cols-[minmax(19rem,max-content)_4rem_5.5rem_5.5rem_minmax(7.25rem,1fr)_5.5rem_minmax(min-content,auto)]"
                    >
                        <div
                            role="rowgroup"
                            class="xl:contents"
                        >
                            <div
                                role="row"
                                class="sr-only xl:not-sr-only xl:col-span-full xl:grid xl:grid-cols-subgrid xl:items-center xl:gap-3 xl:px-3 xl:py-1"
                            >
                                <div
                                    v-for="column in columns"
                                    :key="column.key"
                                    role="columnheader"
                                    :class="{ 'sr-only': column.key === 'actions', 'xl:text-right': column.key === 'age' }"
                                >
                                    {{ column.label }}
                                </div>
                            </div>
                        </div>
                        <div
                            role="rowgroup"
                            class="xl:contents"
                        >
                            <DPatientDirectoryRow
                                v-for="match in hits"
                                :key="match.id"
                                :match="match"
                                :return-to="returnTo"
                            >
                                <template #open>
                                    <VCButton
                                        as="a"
                                        :href="recordURL(match)"
                                        size="sm"
                                        color="neutral"
                                        variant="soft"
                                        @click="openPatient($event, match)"
                                    >
                                        <VCIcon
                                            name="fa6-solid:arrow-right"
                                            aria-hidden="true"
                                            class="me-1"
                                        />Patient öffnen
                                    </VCButton>
                                </template>
                                <template #actions="scope">
                                    <slot
                                        name="actions"
                                        v-bind="scope"
                                    />
                                </template>
                            </DPatientDirectoryRow>
                        </div>
                    </div>
                </div>
            </section>
            <section
                aria-label="Patienten"
                class="min-w-0"
            >
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 class="section-label">
                        Patienten
                    </h2>
                    <span
                        v-if="queryId"
                        class="text-xs tabular-nums"
                    >{{ total.toLocaleString('de-DE') }} insgesamt</span>
                </div>
                <p class="text-xs text-fg-muted">
                    Enthält nur Patienten, deren Daten im Suchmodul dieses Standorts vorliegen.
                </p>
                <VCAlert
                    v-if="listError"
                    color="error"
                    variant="soft"
                    size="sm"
                    class="mb-2"
                >
                    Die eigenen Fälle konnten nicht geladen werden.
                    <VCButton
                        type="button"
                        size="sm"
                        color="neutral"
                        variant="outline"
                        @click="load"
                    >
                        Erneut versuchen
                    </VCButton>
                </VCAlert>
                <div
                    role="table"
                    aria-label="Patienten des Standorts"
                    :aria-busy="loading"
                    class="rounded-md border border-border bg-bg xl:grid
                        xl:grid-cols-[minmax(19rem,max-content)_4rem_5.5rem_5.5rem_minmax(7.25rem,1fr)_5.5rem_minmax(min-content,auto)]"
                    :class="{ 'opacity-60': loading && rows.length }"
                >
                    <div
                        role="rowgroup"
                        class="xl:contents"
                    >
                        <div
                            role="row"
                            class="grid grid-cols-2 items-center gap-3 px-3 py-1 xl:col-span-full xl:grid-cols-subgrid"
                        >
                            <div
                                v-for="column in columns"
                                :key="column.key"
                                role="columnheader"
                                :aria-sort="column.sortable ? ariaSort(column.key) : undefined"
                                :class="[
                                    column.key === 'actions' ? 'sr-only' : !column.sortable ? 'sr-only xl:not-sr-only' : '',
                                    { 'xl:text-right': column.key === 'age' },
                                ]"
                            >
                                <button
                                    v-if="column.sortable"
                                    type="button"
                                    class="min-h-6 min-w-6 text-left text-sm font-semibold"
                                    @click="toggleSort(column.key)"
                                >
                                    {{ column.label }}
                                    <VCIcon
                                        v-if="sort.replace(/^-/, '') === column.key"
                                        :name="sort.startsWith('-') ? 'fa6-solid:arrow-down' : 'fa6-solid:arrow-up'"
                                        aria-hidden="true"
                                    />
                                </button>
                                <template v-else>
                                    {{ column.label }}
                                </template>
                            </div>
                        </div>
                    </div>
                    <div
                        role="rowgroup"
                        class="xl:contents"
                    >
                        <template v-if="loading && !rows.length">
                            <div
                                v-for="n in 5"
                                :key="n"
                                role="row"
                                class="h-10 border-t border-border px-3 py-2 xl:col-span-full"
                            >
                                <div role="cell">
                                    <VCPlaceholder
                                        class="h-6 w-full"
                                        animation="wave"
                                    />
                                </div>
                            </div>
                        </template>
                        <DPatientDirectoryRow
                            v-for="match in rows"
                            :key="match.id"
                            :match="match"
                            :return-to="returnTo"
                        >
                            <template #open>
                                <VCButton
                                    as="a"
                                    :href="recordURL(match)"
                                    size="sm"
                                    color="neutral"
                                    variant="soft"
                                    @click="openPatient($event, match)"
                                >
                                    <VCIcon
                                        name="fa6-solid:arrow-right"
                                        aria-hidden="true"
                                        class="me-1"
                                    />Patient öffnen
                                </VCButton>
                            </template>
                            <template #actions="scope">
                                <slot
                                    name="actions"
                                    v-bind="scope"
                                />
                            </template>
                        </DPatientDirectoryRow>
                    </div>
                </div>
                <p
                    class="sr-only"
                    aria-live="polite"
                >
                    {{ loading ? 'Patienten werden geladen …' : '' }}
                </p>
                <nav
                    aria-label="Seiten der eigenen Fälle"
                    class="mt-3"
                >
                    <VCPagination
                        class="flex-wrap"
                        :total="total"
                        :limit="50"
                        :offset="(page - 1) * 50"
                        :busy="loading"
                        @load="setPage(Math.floor($event.offset / 50) + 1)"
                    />
                </nav>
            </section>
        </template>
    </div>
</template>

<style scoped>
.patient-directory :deep(:is(button, a, input, h2):focus-visible) {
    outline: 2px solid var(--vc-color-primary-500);
    outline-offset: 2px;
    box-shadow: none;
}
.patient-directory :deep(:is(button, a)) {
    min-width: 24px;
    min-height: 24px;
}
</style>
