import { createHash } from 'node:crypto';
import type { IAssistantConfig, IAssistantUser } from '../types';

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 1000;
const REQUEST_TIMEOUT_MS = 10_000;

interface IIntrospectionResponse {
    active?: boolean;
    sub?: string;
    name?: string;
    permissions?: { name?: string }[];
}

interface ICacheEntry {
    user: IAssistantUser | null;
    expiresAt: number;
}

/**
 * Introspects a bearer token against Authup (`POST {authupUrl}token/introspect`,
 * form-encoded, same Bearer header, 10 s timeout) and caches the result for 60 s,
 * keyed by a SHA-256 of the token. The cache holds at most 1000 tokens. Returns
 * null when the token is inactive or Authup does not answer.
 */
export class TokenIntrospector {
    /** In order of insertion, which is also the order of expiry. */
    private readonly cache = new Map<string, ICacheEntry>();

    constructor(private readonly fetchImpl?: typeof fetch) {}

    async introspect(config: IAssistantConfig, token: string): Promise<IAssistantUser | null> {
        const key = createHash('sha256').update(token).digest('hex');
        const cached = this.cache.get(key);

        if (cached && cached.expiresAt > Date.now()) {
            return cached.user;
        }

        const doFetch = this.fetchImpl ?? fetch;
        const url = `${config.authupUrl}token/introspect`;

        let response: Response;

        try {
            response = await doFetch(url, {
                method: 'POST',
                headers: {
                    'content-type': 'application/x-www-form-urlencoded',
                    authorization: `Bearer ${token}`,
                },
                body: `token=${encodeURIComponent(token)}`,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });
        } catch {
            return null;
        }

        if (!response.ok) {
            return null;
        }

        let data: IIntrospectionResponse;

        try {
            data = await response.json() as IIntrospectionResponse;
        } catch {
            return null;
        }

        const user: IAssistantUser | null = data.active === true && data.sub ?
            {
                id: data.sub,
                name: data.name ?? '',
                permissions: (data.permissions ?? [])
                    .map((p) => p.name)
                    .filter((n): n is string => typeof n === 'string'),
            } :
            null;

        this.remember(key, user);

        return user;
    }

    private remember(key: string, user: IAssistantUser | null): void {
        const now = Date.now();

        for (const [cachedKey, entry] of this.cache) {
            if (entry.expiresAt > now) {
                break;
            }

            this.cache.delete(cachedKey);
        }

        this.cache.delete(key);

        if (this.cache.size >= CACHE_MAX_ENTRIES) {
            const oldest = this.cache.keys().next().value;

            if (oldest !== undefined) {
                this.cache.delete(oldest);
            }
        }

        this.cache.set(key, { user, expiresAt: now + CACHE_TTL_MS });
    }
}

let shared: TokenIntrospector | undefined;

export function getTokenIntrospector(): TokenIntrospector {
    shared ??= new TokenIntrospector();

    return shared;
}
