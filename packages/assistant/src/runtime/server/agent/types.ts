import type {
    AssistantErrorCode,
    AssistantEvent,
    AssistantMode,
    UseCase,
} from '../../shared/types';
import type {
    IAssistantConfig,
    IAssistantUser,
    IConversationState,
    IDipClient,
    IModelProvider,
    IModelUsage,
    ITool,
    IToolContext,
    ModelMessage,
} from '../types';

/** A conversation as held by the store. Messages are already compacted (user/assistant only). */
export interface IConversation {
    id: string;
    userId: string;
    /** Fixed at creation; a request for another use case starts a new conversation. */
    useCase: UseCase;
    /** Fixed at creation, like the use case. */
    mode: AssistantMode;
    messages: ModelMessage[];
    state: IConversationState;
    turns: number;
    updatedAt: number;
    /** True while a turn is running; a second request gets 409. */
    running: boolean;
}

/** Options for one agent turn. */
export interface IRunTurnOptions {
    config: IAssistantConfig;
    provider: IModelProvider;
    tools: ITool[];
    user: IAssistantUser;
    useCase: UseCase;
    mode?: AssistantMode;
    conversation: IConversation;
    message: string;
    emit: (event: AssistantEvent) => void;
    signal: AbortSignal;
    dip: IDipClient;
    /** Passed through to IToolContext.access. */
    access?: IToolContext['access'];
}

/** One tool call as recorded in the audit log. */
export interface IAuditToolCall {
    name: string;
    arguments: unknown;
    ok: boolean;
    ms: number;
}

/** One JSON line of the audit log. */
export interface IAuditEntry {
    type: 'turn' | 'feedback' | 'access';
    /** Access lines: the tool that read patient data. */
    tool?: string;
    /** Access lines of find_patient: the code or pseudonym looked up. */
    lookup?: string;
    time: string;
    userId: string;
    conversationId: string;
    turn?: number;
    useCase?: UseCase;
    mode?: AssistantMode;
    question?: string;
    toolCalls?: IAuditToolCall[];
    /** Handle → DIP query id, for the queries known after the turn. */
    queries?: Record<string, string>;
    /** Care mode: handle → pseudonym of every patient a tool returned in this conversation so far. */
    patients?: Record<string, string>;
    provider?: string;
    steps?: number;
    durationMs?: number;
    usage?: IModelUsage;
    unverifiedNumbers?: string[];
    errorCode?: AssistantErrorCode;
    /** The client went away before the turn finished; the turn was not added to the conversation. */
    cancelled?: boolean;
    /** Feedback fields. */
    rating?: 'up' | 'down';
    comment?: string;
}

/** Result of a turn, returned by runTurn for the route's audit line. */
export interface ITurnResult {
    steps: number;
    durationMs: number;
    usage: IModelUsage;
    unverifiedNumbers: string[];
    errorCode?: AssistantErrorCode;
    /** The signal was aborted by the client (not by the turn deadline). */
    cancelled: boolean;
    toolCalls: IAuditToolCall[];
    answer?: string;
}
