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
            '@similarity-fixtures': path.resolve(import.meta.dirname, '../../http-kit/test/fixtures/similarity'),
            '@similarity-test-utils': path.resolve(import.meta.dirname, '../../http-kit/test/utils/similarity.ts'),
            '#imports': path.resolve(import.meta.dirname, './utils/nuxt.ts'),
            '#app': path.resolve(import.meta.dirname, './utils/nuxt.ts'),
            '@dnpm-dip/vue/testing': path.resolve(import.meta.dirname, '../../vue/src/testing'),
            '@dnpm-dip/http-kit/testing': path.resolve(import.meta.dirname, '../../http-kit/src/testing'),
            '@dnpm-dip/vue': path.resolve(import.meta.dirname, '../../vue/src'),
            '@dnpm-dip/http-kit': path.resolve(import.meta.dirname, '../../http-kit/src'),
            '@dnpm-dip/kit': path.resolve(import.meta.dirname, '../../kit/src'),
        },
    },
});
