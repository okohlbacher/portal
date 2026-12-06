<script setup lang="ts">
import type { PatientMatchBase } from '@dnpm-dip/http-kit';

defineProps<{
    match: PatientMatchBase,
    returnTo: string,
    stacked?: boolean
}>();
defineSlots<{
    open: () => unknown,
    actions?: (scope: { match: PatientMatchBase, returnTo: string }) => unknown
}>();
</script>

<template>
    <div
        :role="stacked ? undefined : 'row'"
        class="min-w-0 px-3 py-2 text-sm"
        :class="stacked ? '' : 'border-t border-border md:col-span-full md:grid md:min-h-10 md:grid-cols-subgrid md:items-center md:gap-3 md:py-1'"
    >
        <div
            :role="stacked ? undefined : 'cell'"
            class="min-w-0 break-all font-mono text-sm"
        >
            {{ match.id }}
        </div>
        <div
            :role="stacked ? undefined : 'cell'"
            class="tabular-nums"
            :class="stacked ? 'hidden' : 'sr-only md:not-sr-only md:text-right'"
        >
            {{ Math.trunc(match.age.value) }}
        </div>
        <div
            :role="stacked ? undefined : 'cell'"
            :class="stacked ? 'hidden' : 'sr-only md:not-sr-only'"
        >
            {{ match.gender.display }}
        </div>
        <div
            :role="stacked ? undefined : 'cell'"
            :class="stacked ? 'hidden' : 'sr-only md:not-sr-only'"
        >
            {{ match.vitalStatus.display }}
        </div>
        <p
            :class="stacked ? 'mb-2 tabular-nums' : 'mb-2 tabular-nums md:hidden'"
            :aria-hidden="stacked ? undefined : true"
        >
            {{ Math.trunc(match.age.value) }} J. · {{ match.gender.display }} · {{ match.vitalStatus.display }}
        </p>
        <div
            :role="stacked ? undefined : 'cell'"
            class="flex flex-wrap gap-2"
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
