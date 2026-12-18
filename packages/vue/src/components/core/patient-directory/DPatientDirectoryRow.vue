<script setup lang="ts">
import type { PatientDirectoryEntry } from '@dnpm-dip/http-kit';
import { computed } from 'vue';

const props = defineProps<{
    match: PatientDirectoryEntry,
    returnTo: string
}>();

defineSlots<{
    open: () => unknown,
    actions?: (scope: { match: PatientDirectoryEntry, returnTo: string }) => unknown
}>();

const diagnosis = computed(() => [props.match.mainDiagnosis?.code, props.match.mainDiagnosis?.display].filter(Boolean).join(' '));
const decision = computed(() => props.match.lastBoardDecision?.split('-').reverse().join('.'));
const summary = computed(() => [decision.value ? `Beschluss ${decision.value}` : 'kein Beschluss', diagnosis.value, props.match.solved ? 'gelöst' : ''].filter(Boolean).join(' · '));
</script>

<template>
    <div
        role="row"
        class="min-w-0 border-t border-border px-3 py-1 text-sm
            xl:col-span-full xl:grid xl:min-h-10 xl:grid-cols-subgrid xl:items-center xl:gap-3"
    >
        <div
            role="cell"
            class="flex min-w-0 items-baseline gap-2 font-mono text-sm"
        >
            <template v-if="match.shortId">
                <span
                    class="shrink-0 font-bold tracking-wide"
                    aria-hidden="true"
                    :title="`Pseudonym ${match.id}`"
                >{{ match.shortId }}<span v-if="match.shortIdShared">*</span></span>
                <span class="sr-only">
                    Kurzkennung {{ match.shortId.split('').join(' ') }}{{ match.shortIdShared ? ', mehrfach vergeben' : '' }}
                </span>
            </template>
            <span
                v-else
                class="min-w-0 break-all"
            >{{ match.id }}</span>
        </div>
        <div
            role="cell"
            class="sr-only tabular-nums xl:not-sr-only xl:text-right"
        >
            {{ Math.trunc(match.age.value) }}
        </div>
        <div
            role="cell"
            class="sr-only xl:not-sr-only"
        >
            {{ match.gender.display }}
        </div>
        <div
            role="cell"
            class="sr-only xl:not-sr-only"
        >
            {{ match.vitalStatus.display }}
        </div>
        <p
            class="mb-0 tabular-nums xl:hidden"
            aria-hidden="true"
        >
            {{ Math.trunc(match.age.value) }} J. · {{ match.gender.display }} · {{ match.vitalStatus.display }}
        </p>
        <div
            role="cell"
            class="sr-only xl:not-sr-only xl:min-w-0"
            :title="diagnosis"
            :aria-label="(diagnosis || 'keine Diagnose') + (match.solved ? ', gelöst' : '')"
        >
            <div
                v-if="match.mainDiagnosis"
                class="flex min-w-0 gap-1"
            >
                <span class="shrink-0 whitespace-nowrap font-mono">{{ match.mainDiagnosis.code }}</span>
                <span class="truncate text-fg-muted">{{ match.mainDiagnosis.display }}</span>
                <span
                    v-if="match.solved"
                    class="shrink-0 rounded-sm border border-border px-1 text-xs"
                >gelöst</span>
            </div>
            <template v-else>
                <span aria-hidden="true">–</span>
                <span class="sr-only">keine Diagnose</span>
            </template>
        </div>
        <div
            role="cell"
            class="sr-only tabular-nums xl:not-sr-only"
        >
            <template v-if="decision">
                {{ decision }}
            </template>
            <template v-else>
                <span aria-hidden="true">–</span>
                <span class="sr-only">kein Beschluss</span>
            </template>
        </div>
        <p
            class="mb-1 truncate tabular-nums xl:hidden"
            aria-hidden="true"
            :title="summary"
        >
            {{ summary }}
        </p>
        <div
            role="cell"
            class="flex flex-wrap gap-1 xl:flex-nowrap xl:gap-x-2"
        >
            <slot name="open" />
            <slot
                name="actions"
                :match="match"
                :return-to="returnTo"
            />
        </div>
    </div>
</template>
