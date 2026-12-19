import path from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'happy-dom',
        include: ['test/unit/**/*.spec.ts'],
        injectCjsGlobals: false,
    },
    plugins: [vue()],
    resolve: {
        alias: {
            '#app': 'nuxt/app',
            '#imports': 'nuxt/app',
            '@dnpm-dip/vue/testing': path.resolve(import.meta.dirname, '../../vue/src/testing'),
            '@dnpm-dip/http-kit/testing': path.resolve(import.meta.dirname, '../../http-kit/src/testing'),
            '@dnpm-dip/vue': path.resolve(import.meta.dirname, '../../vue/src'),
            '@dnpm-dip/http-kit': path.resolve(import.meta.dirname, '../../http-kit/src'),
            '@dnpm-dip/kit': path.resolve(import.meta.dirname, '../../kit/src'),
        },
    },
});
