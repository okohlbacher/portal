// @vitest-environment node
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { TokenIntrospector } from '../../../../src/runtime/server/agent/introspect';
import type { IAssistantConfig } from '../../../../src/runtime/server/types';

function config(overrides: Partial<IAssistantConfig> = {}): IAssistantConfig {
    return {
        enabled: true,
        profile: 'demo',
        provider: 'fake',
        model: 'fake',
        effort: 'medium',
        endpoint: '',
        apiKey: '',
        allowedHosts: [],
        codexBin: 'codex',
        codexHome: '',
        claudeBin: 'claude',
        auditFile: '',
        maxSteps: 8,
        stepTimeoutMs: 90_000,
        dipTimeoutMs: 30_000,
        rateLimitPerMinute: 10,
        apiUrl: 'http://api/',
        authupUrl: 'http://authup/',
        ...overrides,
    };
}

function fakeFetch(handler: (url: string, init?: RequestInit) => Response) {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fn = (async (url: URL | string, init?: RequestInit) => {
        calls.push({ url: String(url), init });

        return handler(String(url), init);
    }) as typeof fetch;

    return { fn, calls };
}

describe('TokenIntrospector', () => {
    it('posts the token form-encoded with the same Bearer header', async () => {
        const { fn, calls } = fakeFetch(() => new Response(
            JSON.stringify({
                active: true, 
                sub: 'user-1', 
                name: 'Test', 
                permissions: [{ name: 'mtb_query_submit' }], 
            }),
            { status: 200 },
        ));
        const introspector = new TokenIntrospector(fn);
        const user = await introspector.introspect(config(), 'secret-token');

        expect(user).toEqual({
            id: 'user-1',
            name: 'Test',
            permissions: ['mtb_query_submit'],
        });
        expect(calls).toHaveLength(1);
        expect(calls[0]?.url).toBe('http://authup/token/introspect');
        expect(calls[0]?.init?.method).toBe('POST');
        expect((calls[0]?.init?.headers as Record<string, string>).authorization).toBe('Bearer secret-token');
        expect((calls[0]?.init?.headers as Record<string, string>)['content-type']).toBe('application/x-www-form-urlencoded');
        expect(calls[0]?.init?.body).toBe('token=secret-token');
    });

    it('returns null when the token is inactive', async () => {
        const { fn } = fakeFetch(() => new Response(JSON.stringify({ active: false }), { status: 200 }));
        const introspector = new TokenIntrospector(fn);

        expect(await introspector.introspect(config(), 'bad-token')).toBeNull();
    });

    it('returns null on a non-ok response', async () => {
        const { fn } = fakeFetch(() => new Response('error', { status: 500 }));
        const introspector = new TokenIntrospector(fn);

        expect(await introspector.introspect(config(), 'token')).toBeNull();
    });

    it('caches the result for 60 s keyed by token hash', async () => {
        const { fn, calls } = fakeFetch(() => new Response(
            JSON.stringify({
                active: true, 
                sub: 'user-1', 
                permissions: [], 
            }),
            { status: 200 },
        ));
        const introspector = new TokenIntrospector(fn);

        await introspector.introspect(config(), 'token-a');
        await introspector.introspect(config(), 'token-a');

        expect(calls).toHaveLength(1);

        // A different token is a different cache key.
        await introspector.introspect(config(), 'token-b');

        expect(calls).toHaveLength(2);
    });

    it('caches negative results too', async () => {
        const { fn, calls } = fakeFetch(() => new Response(JSON.stringify({ active: false }), { status: 200 }));
        const introspector = new TokenIntrospector(fn);

        await introspector.introspect(config(), 'bad-token');
        await introspector.introspect(config(), 'bad-token');

        expect(calls).toHaveLength(1);
    });

    it('holds at most 1000 tokens and drops the oldest first', async () => {
        const { fn, calls } = fakeFetch(() => new Response(JSON.stringify({ active: false }), { status: 200 }));
        const introspector = new TokenIntrospector(fn);

        for (let i = 0; i <= 1000; i++) {
            await introspector.introspect(config(), `token-${i}`);
        }

        await introspector.introspect(config(), 'token-1000');

        expect(calls).toHaveLength(1001);

        await introspector.introspect(config(), 'token-0');

        expect(calls).toHaveLength(1002);
    });

    it('returns null when Authup does not answer before the deadline', async () => {
        // Authup never answers; the request only ends when its signal aborts.
        const fn = (async (_url: URL | string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;

            if (signal?.aborted) {
                reject(signal.reason);
            }

            signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        })) as typeof fetch;
        // The deadline passes at once.
        const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new DOMException('timeout', 'TimeoutError')));
        const introspector = new TokenIntrospector(fn);

        await expect(introspector.introspect(config(), 'token')).resolves.toBeNull();
        expect(timeout).toHaveBeenCalledWith(10_000);

        timeout.mockRestore();
    });
});
