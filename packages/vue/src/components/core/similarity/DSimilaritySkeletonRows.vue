<script setup lang="ts">
import { VCPlaceholder } from '@vuecs/placeholder';
</script>
<template>
    <div
        class="rounded-md border border-border bg-bg"
        aria-hidden="true"
    >
        <div
            v-for="n in 3"
            :key="n"
            class="flex h-[89px] flex-col justify-center gap-2 border-b border-border px-3 last:border-b-0"
        >
            <VCPlaceholder
                animation="wave"
                class="h-4 w-2/3"
            />
            <VCPlaceholder
                animation="wave"
                class="h-4 w-full"
            />
        </div>
    </div>
</template>
