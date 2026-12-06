<script setup lang="ts">
import { extend } from '@vuecs/core';
import { similarityFocus } from './utils';
import type { MetricDescriptor } from '@dnpm-dip/http-kit';
import { VCIcon } from '@vuecs/icon';
import { VCButton } from '@vuecs/button';

defineProps<{
    descriptor : MetricDescriptor,
    value : string,
    customised? : boolean
}>();

const emit = defineEmits<{ 'update:value' : [id : string] }>();
</script>
<template>
    <div
        v-if="descriptor.presets.length > 1 || customised"
        class="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Vorgaben"
    >
        <VCButton
            v-for="preset in descriptor.presets.length > 1 ? descriptor.presets : []"
            :key="preset.id"
            :theme-class="{ root: extend(similarityFocus) }"
            :color="value === preset.id ? 'primary' : 'neutral'"
            :variant="value === preset.id ? 'solid' : 'outline'"
            size="sm"
            :aria-pressed="value === preset.id"
            @click="emit('update:value', preset.id)"
        >
            <VCIcon
                v-if="value === preset.id"
                name="fa6-solid:check"
                aria-hidden="true"
            />
            {{ preset.label }}{{ customised && value === preset.id ? ' (angepasst)' : '' }}
        </VCButton>
        <VCButton
            v-if="customised"
            :theme-class="{ root: extend(similarityFocus) }"
            color="neutral"
            variant="outline"
            size="sm"
            @click="emit('update:value', value)"
        >
            <VCIcon name="fa6-solid:rotate-left" /> Auf Vorgabe zurücksetzen
        </VCButton>
    </div>
</template>
