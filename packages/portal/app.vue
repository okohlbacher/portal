<template>
    <NuxtLayout>
        <NuxtPage />
    </NuxtLayout>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useHead, useRoute } from '#imports';
import { formatPageTitle, resolvePageTitle } from './core';

const route = useRoute();

useHead({
    title: computed(() => resolvePageTitle(route.path) ?? ''),
    titleTemplate: (title?: string) => formatPageTitle(title),
});
</script>
