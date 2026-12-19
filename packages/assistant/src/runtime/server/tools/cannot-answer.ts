import type { ITool } from '../types';
import { cannotAnswerSchema } from './schemas';

const REASON_MAX_LENGTH = 300;

const REFUSAL = 'Diese Frage kann ich mit den aggregierten Kohortendaten dieses Standorts nicht beantworten.';
const CARE_REFUSAL = 'Diese Frage kann ich mit den Daten dieses Standorts nicht beantworten.';

function boundedReason(reason: string): string {
    const text = reason.replace(/\s+/g, ' ').trim();

    return text.length > REASON_MAX_LENGTH ? `${text.slice(0, REASON_MAX_LENGTH - 1).trimEnd()}…` : text;
}

export function createCannotAnswerTool(care = false): ITool {
    const refusal = care ? CARE_REFUSAL : REFUSAL;
    const when = care ?
        'Use when the data cannot answer the question, when a patient cannot be found, or when it asks you to decide on a treatment.' :
        'Use when the data model cannot express the question, when it asks about a single patient, or when it asks for an individual treatment recommendation.';

    return {
        name: 'cannot_answer',
        label: 'Nicht beantwortbar',
        description: `${when} This ends the turn: the user sees a fixed refusal followed by your reason, and you cannot add anything afterwards. Write the reason as one short German sentence naming the limitation.`,
        schema: cannotAnswerSchema,
        async run() {
            return { acknowledged: true };
        },
        summarize: () => 'Frage nicht beantwortbar',
        answer: (args: { reason: string }) => {
            const reason = boundedReason(args.reason);

            return reason ? `${refusal} Grund: ${reason}` : refusal;
        },
    };
}
