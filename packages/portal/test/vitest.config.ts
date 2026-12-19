import path from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['test/unit/**/*.spec.ts'],
        injectCjsGlobals: false,
    },
    plugins: [vue()],
    resolve: {
        alias: {
            '@dnpm-dip/vue': path.resolve(import.meta.dirname, '../../vue/src'),
            '#app': 'nuxt/app',
            '#imports': 'nuxt/app',
        },
    },
});
