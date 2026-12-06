<script setup lang="ts">
import type { ParameterSpec } from '@dnpm-dip/http-kit';

defineProps<{
    spec : ParameterSpec,
    value : unknown,
    disabled? : boolean
}>();
</script>
<template>
    <div
        :data-parameter="spec.id"
        class="text-xs text-fg-muted"
    >
        {{ spec.label }}: {{ JSON.stringify(value) ?? '–' }} (nur lesbar)
    </div>
</template>
