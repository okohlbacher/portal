/*
 * Server-only contracts. Never import this folder from pages, components or plugins.
 */
import type { ZodType } from 'zod';
import type { AssistantEvent, UseCase } from '../shared/types';

// ---------------------------------------------------------------- settings

export type ProviderId = 'codex-cli' | 'claude-cli' | 'openai' | 'fake';

/** `demo`: synthetic data, any provider. `local`: real data, only `openai` against an allowed host, never a CLI provider. */
export type AssistantProfile = 'demo' | 'local';

export interface IAssistantConfig {
    enabled: boolean;
    /** Offers the care mode (single patients of this site). Real data still needs the `local` profile. */
    careMode: boolean;
    /** Allows care mode in the `demo` profile; only for a DIP with synthetic data. */
    careModeDemo?: boolean;
    profile: AssistantProfile;
    provider: ProviderId;
    /** e.g. `gpt-6.3-astra` (codex-cli), `claude-opus-5-5` (claude-cli) or `openai/gpt-oss-120b` (openai). */
    model: string;
    /** codex-cli and claude-cli: `low` | `medium` | `high`. */
    effort: string;
    /** openai only: base URL ending in `/v1/`. */
    endpoint: string;
    apiKey: string;
    /** openai only: host names `endpoint` may point to; empty = any (demo profile only). */
    allowedHosts: string[];
    /** codex-cli only: absolute path of the binary, and the CODEX_HOME holding its login. */
    codexBin: string;
    codexHome: string;
    /** claude-cli only: the binary; the login comes from CLAUDE_CODE_OAUTH_TOKEN or the user's keychain. */
    claudeBin: string;
    /** JSONL audit file; empty = audit to stdout. */
    auditFile: string;
    maxSteps: number;
    /** Deadline for one model call. */
    stepTimeoutMs: number;
    /** Deadline for one DIP API call. */
    dipTimeoutMs: number;
    /** Chat requests per user and minute. */
    rateLimitPerMinute: number;
    /** DIP API base URL ending in `/`, e.g. `http://backend:9000/` or `https://host/api/`. */
    apiUrl: string;
    /** Authup base URL ending in `/`, for token introspection. */
    authupUrl: string;
}

// ---------------------------------------------------------------- DIP access

export interface IDipRequestOptions {
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
    signal?: AbortSignal;
}

export interface IDipClientOptions {
    /** DIP API base URL ending in `/`. */
    baseURL: string;
    token: string;
    timeoutMs: number;
    /** Injected in tests. */
    fetch?: typeof fetch;
}

/** Thin JSON client bound to one user's bearer token. Paths are relative: `mtb/queries`. */
export interface IDipClient {
    get<T>(path: string, options?: IDipRequestOptions): Promise<T>;
    post<T>(path: string, body: unknown, options?: IDipRequestOptions): Promise<T>;
    put<T>(path: string, body: unknown, options?: IDipRequestOptions): Promise<T>;
    delete<T>(path: string, options?: IDipRequestOptions): Promise<T>;
}

/** Result of token introspection, reduced to what the route needs. */
export interface IAssistantUser {
    /** `sub` of the token. Conversations and rate limits are keyed by it. */
    id: string;
    name: string;
    permissions: string[];
}

// ---------------------------------------------------------------- conversation state seen by tools

/**
 * A DIP query created in this conversation. The model only ever sees `handle` (`q1`, `q2`, ...);
 * it cannot name a DIP query id, so it cannot reach other users' sessions.
 */
export interface IQueryRecord {
    handle: string;
    useCase: UseCase;
    /** Validated simplified criteria (see `tools/`), kept to re-submit after the 10-minute session expiry. */
    criteria: unknown;
    /** Current DIP session id; changes when a tool re-submits after expiry. */
    queryId: string;
    count: number;
    total?: number;
    /** German population statement of the latest card, for the system prompt of later turns. */
    statement?: string;
    updatedAt: number;
}

/**
 * A patient found by a care-mode tool. The model sees only `handle` (`p1`, ...) and the short code,
 * never the pseudonym, and can only name patients that a tool returned in this conversation.
 */
export interface IPatientRef {
    handle: string;
    /** DIP pseudonym. */
    id: string;
    /** 6-character code shown in the portal; not unique. */
    shortId: string;
    /** find_patient returned more than one patient for the code; reading needs the user's choice in a later turn. */
    ambiguous?: boolean;
    /** `IConversationState.turn` in which a tool returned this patient. */
    foundInTurn?: number;
    /**
     * What tools last returned about this patient, by kind (`directory`, `record`, `similarity`), without
     * handle or pseudonym; number-check evidence for later turns.
     */
    facts?: unknown;
}

export interface IConversationState {
    queries: Record<string, IQueryRecord>;
    /** Next handle number. */
    nextHandle: number;
    /** Care mode only. */
    patients?: Record<string, IPatientRef>;
    nextPatient?: number;
    /** Care mode: the local query without criteria that the directory and record routes need. */
    careSession?: { queryId: string; openedAt: number };
    /** Number of the current turn (1-based), set by the loop when a turn starts. */
    turn?: number;
}

// ---------------------------------------------------------------- tools

export interface IToolContext {
    /** Use case selected for this turn in the page. */
    useCase: UseCase;
    user: IAssistantUser;
    dip: IDipClient;
    state: IConversationState;
    /** Send a `query` or `result` card to the browser. Steps are emitted by the loop, not by tools. */
    emit(event: AssistantEvent): void;
    signal: AbortSignal;
    /**
     * Care mode: writes an audit line before a tool reads patient data from DIP.
     * Rejects when the line cannot be written; the tool must then not read.
     */
    access?: (record: {
        tool: string;
        patients: IPatientRef[];
        /** find_patient: the code or pseudonym looked up. */
        lookup?: string;
    }) => Promise<void>;
    /**
     * Care mode: true when a user message of this conversation contains `text` as a whole word, ignoring case.
     * find_patient looks up only such text, so a code or pseudonym from a record or tool result cannot open another patient.
     */
    userWrote?: (text: string) => boolean;
}

export interface IToolOptions {
    /** Care mode: adds the single-patient tools. */
    care?: boolean;
    /** Care mode and `{uc}_similarity_search`: adds find_similar_patients. */
    similarity?: boolean;
    /** The site offers care mode; describe_data then points single-patient questions to it. */
    careAvailable?: boolean;
}

export interface ITool<A = any> {
    /** snake_case, e.g. `run_query`. */
    name: string;
    /** English, for the model. */
    description: string;
    /** German, for the step list, e.g. `Abfrage ausführen`. */
    label: string;
    /** Validates the model's arguments (strict: unknown keys rejected). Its JSON schema goes to the model. */
    schema: ZodType<A>;
    /**
     * Returns a compact JSON-serialisable result for the model: aggregates only, never patient-level rows.
     * Throws `ToolError` with an English message the model can act on (wrong code, empty criteria, ...).
     */
    run(ctx: IToolContext, args: A): Promise<unknown>;
    /** German one-line summary of a successful result for the step list, e.g. `312 Treffer`. */
    summarize?(result: unknown): string;
    /**
     * Makes the tool end the turn: after a successful call the loop sends this German text as the
     * answer, without another model call.
     */
    answer?(args: A): string;
}

// ---------------------------------------------------------------- model providers

export interface IToolCall {
    id: string;
    name: string;
    /** Parsed JSON, not yet validated. */
    arguments: unknown;
}

export type ModelMessage =    | { role: 'user'; content: string } |
    /** A final answer of an earlier turn. */
    { role: 'assistant'; content: string } |
    { role: 'tool_calls'; calls: IToolCall[] } |
    /** `content` is the JSON text of the tool result, or of `{ "error": "..." }`. */
    {
        role: 'tool_result'; 
        callId: string; 
        name: string; 
        content: string 
    };

export interface IToolSpec {
    name: string;
    description: string;
    /** JSON schema of the arguments (from `z.toJSONSchema(tool.schema)`). */
    parameters: Record<string, unknown>;
}

export interface IModelRequest {
    system: string;
    messages: ModelMessage[];
    tools: IToolSpec[];
    signal?: AbortSignal;
}

export interface IModelUsage {
    inputTokens: number;
    outputTokens: number;
}

export type ModelDecision =    | {
    type: 'tool_calls'; 
    calls: IToolCall[]; 
    usage?: IModelUsage 
} |
    {
        type: 'answer'; 
        text: string; 
        usage?: IModelUsage 
    };

export interface IModelProvider {
    /** e.g. `codex-cli:gpt-6.3-astra`; reported in `done` and the audit log. */
    readonly id: string;
    /** One decision per call. Throws `ModelError`. */
    next(request: IModelRequest): Promise<ModelDecision>;
}

export type ModelErrorKind =    | 'timeout' |
    'auth' |
    'rate_limit' |
    'network' |
    'invalid_output' |
    'config' |
    'unknown';
