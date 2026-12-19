import type { IModelProvider, IModelRequest, ModelDecision } from '../types';
import type { FakeProviderScript } from './types';

const DEFAULT_ANSWER = 'Das kann ich mit den verfügbaren Daten leider nicht beantworten. ' +
    'Bitte stellen Sie eine Frage zu den aggregierten Kohortendaten dieses Standorts.';

/**
 * A scripted provider for tests and for trying the page without a model.
 * Without a script it answers every request with a fixed German text.
 */
export function createFakeProvider(script?: FakeProviderScript): IModelProvider {
    let index = 0;

    return {
        id: 'fake',

        async next(request: IModelRequest): Promise<ModelDecision> {
            if (request.signal?.aborted) {
                throw new Error('aborted');
            }

            if (!script || script.length === 0) {
                return { type: 'answer', text: DEFAULT_ANSWER };
            }

            const entry = script[Math.min(index, script.length - 1)];

            index++;

            if (!entry) {
                return { type: 'answer', text: DEFAULT_ANSWER };
            }

            return typeof entry === 'function' ? entry(request) : entry;
        },
    };
}
