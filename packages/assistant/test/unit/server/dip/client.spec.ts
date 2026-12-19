// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createDipClient } from '../../../../src/runtime/server/dip';
import { DipError } from '../../../../src/runtime/server/errors';

function fakeFetch(status: number, body: string, seen: { url?: string; init?: RequestInit }[] = []) {
    return (async (url: URL | string, init?: RequestInit) => {
        seen.push({ url: String(url), init });

        return new Response(body, { status });
    }) as typeof fetch;
}

describe('createDipClient', () => {
    it('sends the bearer token to a relative path with query parameters', async () => {
        const seen: { url?: string; init?: RequestInit }[] = [];
        const dip = createDipClient({
            baseURL: 'http://gw/api/', 
            token: 't0', 
            timeoutMs: 1000, 
            fetch: fakeFetch(200, '{"size":3}', seen),
        });

        await expect(dip.get('mtb/queries/q/patient-matches', { query: { limit: 0, x: undefined } }))
            .resolves.toEqual({ size: 3 });
        expect(seen[0]?.url).toBe('http://gw/api/mtb/queries/q/patient-matches?limit=0');
        expect((seen[0]?.init?.headers as Record<string, string>).authorization).toBe('Bearer t0');
    });

    it('turns gateway issues into a DipError with the status', async () => {
        const dip = createDipClient({
            baseURL: 'http://gw/api/',
            token: 't',
            timeoutMs: 1000,
            fetch: fakeFetch(404, '{"issues":[{"severity":"error","details":"Query returned no results"}]}'),
        });

        await expect(dip.post('rd/queries', {})).rejects.toMatchObject({ status: 404, message: 'Query returned no results' });
    });

    it('accepts an empty 403 body', async () => {
        const dip = createDipClient({
            baseURL: 'http://gw/api/', 
            token: 't', 
            timeoutMs: 1000, 
            fetch: fakeFetch(403, ''), 
        });

        await expect(dip.get('mtb/queries/q/demographics')).rejects.toBeInstanceOf(DipError);
    });

    it('refuses absolute and parent paths', async () => {
        const dip = createDipClient({
            baseURL: 'http://gw/api/', 
            token: 't', 
            timeoutMs: 1000, 
            fetch: fakeFetch(200, '{}'), 
        });

        await expect(dip.get('http://evil/x')).rejects.toBeInstanceOf(DipError);
        await expect(dip.get('../auth/users')).rejects.toBeInstanceOf(DipError);
    });
});
