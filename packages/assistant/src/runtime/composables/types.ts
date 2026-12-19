import type {
    AssistantErrorCode,
    IAssistantStep,
    IQueryCard,
    ResultCard,
} from '../shared/types';

export type AssistantCard = IQueryCard | ResultCard;

/** A step as the browser shows it: a step still running when the turn ends is marked `aborted`. */
export interface IAssistantStepState extends Omit<IAssistantStep, 'status'> {
    status: IAssistantStep['status'] | 'aborted';
}

export interface IAssistantMessage {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    steps: IAssistantStepState[];
    cards: AssistantCard[];
    unverifiedNumbers: string[];
    turn?: number;
    error?: string;
    errorCode?: AssistantErrorCode;
    /** German notice when the turn ended without an answer or error, e.g. after "Abbrechen". */
    notice?: string;
    model?: string;
    durationMs?: number;
}
