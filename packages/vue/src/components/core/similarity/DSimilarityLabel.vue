<script setup lang="ts">
import { toneClass } from './utils';
import type { Label } from '@dnpm-dip/http-kit';

defineProps<{ label? : Label }>();
</script>
<template>
    <span
        v-if="label"
        :data-tone="label.tone"
        class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 text-xs"
        :class="[toneClass(label.tone), ['HIGH', 'MEDIUM', 'LOW'].includes(label.tone) ? 'font-semibold' : 'font-normal']"
    >{{ label.symbol ? `${label.symbol} ` : '' }}{{ label.text }}</span>
    <span v-else>–</span>
</template>
