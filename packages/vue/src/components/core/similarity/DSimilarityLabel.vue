<script setup lang="ts">
import { toneClass } from './utils';
import type { Label } from '@dnpm-dip/http-kit';

withDefaults(defineProps<{ label? : Label, size? : 'sm' | 'xs' }>(), { size: 'sm' });
</script>
<template>
    <span
        v-if="label"
        :data-tone="label.tone"
        class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full"
        :class="[toneClass(label.tone), label.tone === 'MEDIUM' ? 'py-px' : 'py-0.5',
                 ['HIGH', 'MEDIUM'].includes(label.tone) ? 'px-2' : 'px-0', size === 'xs' ? 'text-xs' : 'text-sm',
                 ['HIGH', 'MEDIUM', 'LOW'].includes(label.tone) ? 'font-semibold' : 'font-normal']"
    >{{ label.symbol ? `${label.symbol} ` : '' }}{{ label.text }}</span>
    <span v-else>–</span>
</template>
