import type { AssistantEvent, UseCase } from '../../../../src/runtime/shared/types';
import type { IDipClient, IToolContext } from '../../../../src/runtime/server/types';

type AccessRecord = Parameters<NonNullable<IToolContext['access']>>[0];

export function createToolContext(dip: IDipClient, useCase: UseCase = 'mtb') {
    const emitted: AssistantEvent[] = [];
    /** Care tools' access lines, in order. */
    const accesses: AccessRecord[] = [];
    const ctx: IToolContext = {
        useCase,
        user: {
            id: 'test-user',
            name: 'Test',
            permissions: [],
        },
        dip,
        state: {
            queries: {},
            nextHandle: 1,
            turn: 1,
        },
        emit: (event) => {
            emitted.push(event);
        },
        signal: new AbortController().signal,
        access: async (record) => {
            accesses.push(record);
        },
        // As if the user had written every lookup; the find_patient guard specs replace it.
        userWrote: () => true,
    };

    return {
        ctx, 
        emitted, 
        accesses, 
    };
}
