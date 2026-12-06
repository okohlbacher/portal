import type { App } from 'vue';
import { installSimilarityRegistry as install } from '../../core/similarity/registry';

export function installSimilarityRegistry(app : App) {
    return install(app);
}
