import type { AssistantEvent, UseCase } from '../../../../src/runtime/shared/types';
import type { IDipClient, IToolContext } from '../../../../src/runtime/server/types';

export function createToolContext(dip: IDipClient, useCase: UseCase = 'mtb') {
    const emitted: AssistantEvent[] = [];
    const ctx: IToolContext = {
        useCase,
        user: {
            id: 'test-user', 
            name: 'Test', 
            permissions: [], 
        },
        dip,
        state: { queries: {}, nextHandle: 1 },
        emit: (event) => {
            emitted.push(event);
        },
        signal: new AbortController().signal,
    };

    return { ctx, emitted };
}
