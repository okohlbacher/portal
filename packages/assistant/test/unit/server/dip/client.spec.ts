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

    it('keeps the pseudonym and the query id out of the refusal message', async () => {
        const seen: { url?: string }[] = [];
        const dip = createDipClient({
            baseURL: 'http://gw/api/',
            token: 't',
            timeoutMs: 1000,
            fetch: fakeFetch(200, '{}', seen),
        });
        const path = `mtb/queries/3f2a9c1e-0000-4000-8000-000000000000/patient-record/${encodeURIComponent('PSN..17')}`;
        const error = await dip.get(path).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(DipError);
        expect((error as DipError).message).toBe('Refusing non-relative DIP path: mtb/queries/<id>/patient-record/<redacted>');
        expect(seen).toHaveLength(0);
    });

    it('drops the gateway text of patient routes, which may quote the pseudonym', async () => {
        const echo = '{"issues":[{"severity":"error","details":"No patient PSN-17 in query"}]}';
        const dip = createDipClient({
            baseURL: 'http://gw/api/',
            token: 't',
            timeoutMs: 1000,
            fetch: fakeFetch(400, echo),
        });

        await expect(dip.get('mtb/queries/q/patient-record/PSN-17')).rejects.toMatchObject({ status: 400, message: 'HTTP 400' });
        await expect(dip.post('mtb/queries/q/patient-directory:lookup', { id: 'PSN-17' }))
            .rejects.toMatchObject({ status: 400, message: 'HTTP 400' });
        await expect(dip.post('mtb/similarity/searches', { indexPatientId: 'PSN-17' }))
            .rejects.toMatchObject({ status: 400, message: 'HTTP 400' });
    });

    it('redacts UUIDs in the gateway text of other routes', async () => {
        const dip = createDipClient({
            baseURL: 'http://gw/api/',
            token: 't',
            timeoutMs: 1000,
            fetch: fakeFetch(404, '{"issues":[{"details":"Invalid Query ID 3f2a9c1e-0000-4000-8000-000000000000"}]}'),
        });

        await expect(dip.get('mtb/queries/3f2a9c1e-0000-4000-8000-000000000000/demographics'))
            .rejects.toMatchObject({ status: 404, message: 'Invalid Query ID <id>' });
    });

    it('does not quote a success body that is not JSON', async () => {
        const dip = createDipClient({
            baseURL: 'http://gw/api/',
            token: 't',
            timeoutMs: 1000,
            fetch: fakeFetch(200, '<html>Patient PSN-4711 Fr. Muster</html>'),
        });
        const error = await dip.get('mtb/queries/q/patient-record/PSN-4711').catch((e: unknown) => e);

        expect(error).toBeInstanceOf(DipError);
        expect(error).toMatchObject({ status: 502 });
        expect((error as DipError).message).not.toMatch(/PSN|Muster|html/);
    });
});
