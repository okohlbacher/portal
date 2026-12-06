import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: {
            '@similarity-fixtures': path.resolve(import.meta.dirname, '../../http-kit/test/fixtures/similarity'),
            '@similarity-test-utils': path.resolve(import.meta.dirname, '../../http-kit/test/utils/similarity.ts'),
        },
    },
    test: {
        include: ['test/unit/**/*.spec.ts'],
        injectCjsGlobals: false,
        // Check that kit's structural similarity types accept the transport models.
        typecheck: { enabled: true, include: ['test/unit/**/*.test-d.ts'] },
    },
});
