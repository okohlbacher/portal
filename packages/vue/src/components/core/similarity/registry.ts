import { createAggregatorRegistry } from '@dnpm-dip/kit';
import type { App, Component } from 'vue';
import { inject, provide } from '../../../core';
import DSimilarityControlBoolean from './DSimilarityControlBoolean.vue';
import DSimilarityControlEnum from './DSimilarityControlEnum.vue';
import DSimilarityControlNumber from './DSimilarityControlNumber.vue';
import DSimilarityControlReadOnly from './DSimilarityControlReadOnly.vue';
import DSimilarityEqualizerColumn from './DSimilarityEqualizerColumn.vue';
import type { SimilarityRegistry, SimilarityRendererKey } from './types';

const registrySymbol = Symbol.for('SimilarityRegistry');

/** Creates the built-in controls and aggregator registry with duplicate-safe renderer registration. */
export function createSimilarityRegistry() : SimilarityRegistry {
    const controls = new Map<string, Component>();
    const renderers = new Map<string, Component>();
    const keyOf = (key : SimilarityRendererKey) => JSON.stringify([key.metricId, key.version, key.modality]);
    const registry : SimilarityRegistry = {
        aggregators: createAggregatorRegistry(),
        controls: {
            register(kind, component) {
                if (controls.has(kind)) {
                    throw new Error(`Duplicate similarity control: ${kind}`);
                }

                controls.set(kind, component);
            },
            get: (kind) => controls.get(kind) ?? DSimilarityControlReadOnly,
        },
        renderers: {
            register(key, component) {
                const encoded = keyOf(key);

                if (renderers.has(encoded)) {
                    throw new Error(`Duplicate similarity renderer: ${encoded}`);
                }

                renderers.set(encoded, component);
            },
            find(metricId, version, modality) {
                const candidates : [string, string][] = modality === null ? [[version, '*'], ['*', '*']] : [
                    [version, modality],
                    ['*', modality],
                    [version, '*'],
                    ['*', '*'],
                ];

                for (const [v, m] of candidates) {
                    const found = renderers.get(keyOf({
                        metricId,
                        version: v,
                        modality: m,
                    }));

                    if (found) {
                        return found;
                    }
                }

                return undefined;
            },
        },
    };

    registry.controls.register('WEIGHT_STEP', DSimilarityEqualizerColumn);
    registry.controls.register('ENUM', DSimilarityControlEnum);
    registry.controls.register('BOOLEAN', DSimilarityControlBoolean);
    registry.controls.register('INTEGER', DSimilarityControlNumber);
    registry.controls.register('NUMBER', DSimilarityControlNumber);

    return registry;
}

export function installSimilarityRegistry(app : App) {
    const registry = createSimilarityRegistry();

    provide(registrySymbol, registry, app);

    return registry;
}

/** Returns the installed extension registry, throwing if the app has none. */
export function injectSimilarityRegistry(app? : App) : SimilarityRegistry {
    const registry = inject<SimilarityRegistry>(registrySymbol, app);

    if (!registry) {
        throw new Error('Similarity registry has not been installed.');
    }

    return registry;
}
