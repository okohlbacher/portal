<script setup lang="ts">
import { VCEmptyState } from '@vuecs/elements';
import { VCIcon } from '@vuecs/icon';

defineProps<{ useCase: string }>();
</script>
<template>
    <VCEmptyState>
        <template #icon>
            <VCIcon
                name="fa6-solid:lock"
                aria-hidden="true"
            />
        </template>
        <h2 class="text-sm font-semibold">
            Keine Berechtigung für „Eigene Fälle“
        </h2>
        <p>
            Benötigt werden die Rollen „{{ useCase.toUpperCase() }}: Eigene Fälle“ und
            „{{ useCase.toUpperCase() }}: Privilegierte Rechte Such-Modul“.
            Bitte wenden Sie sich an die Administration Ihres Standorts.
        </p>
    </VCEmptyState>
</template>
