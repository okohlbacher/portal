import { describe, expect, it } from 'vitest';
import type { PatientFilter, QueryBase } from '../../../src';
import { createFakeClient } from '../../../src/testing';

const query: QueryBase = {
    id: 'q-1',
    submittedAt: '2024-01-01T10:00:00Z',
    querier: 'dr-mustermann',
    mode: { code: 'local' },
    criteria: { diagnoses: [{ code: 'C25.0' }] },
    expiresAfter: 900,
    lastUpdate: '2024-01-01T10:05:00Z',
    peers: [{
        site: { code: 'site-b' },
        status: 'online',
        details: 'erreichbar',
    }],
};

const patientFilter: PatientFilter = {
    gender: [{ code: 'male' }],
    ageRange: { min: 18, max: 80 },
};

describe('QueryAPI', () => {
    it('should read one query by id and unwrap the record', async () => {
        const client = createFakeClient({ handlers: { 'GET /mtb/queries/:id': () => query } });
        const response = await client.query.getOne('mtb', 'q-1');

        expect(client.requests[0]?.method).toBe('GET');
        expect(client.requests[0]?.url).toContain('/mtb/queries/q-1');
        expect(client.requests[0]?.params).toEqual({ id: 'q-1' });
        expect(response.querier).toBe('dr-mustermann');
        expect(response.peers[0]?.site.code).toBe('site-b');
    });

    it('should scope the query route by the given use case', async () => {
        const client = createFakeClient({ handlers: { 'GET /rd/queries/:id': () => query } });

        await client.query.getOne('rd', 'q-2');
        expect(client.requests[0]?.url).toContain('/rd/queries/q-2');
    });

    it('should read the patient filter of a query and unwrap the record', async () => {
        const client = createFakeClient({ handlers: { 'GET /mtb/queries/:id/filters/patient': () => patientFilter } });
        const response = await client.query.getPatientFilter('mtb', 'q-1');

        expect(client.requests[0]?.url).toContain('/mtb/queries/q-1/filters/patient');
        expect(client.requests[0]?.params).toEqual({ id: 'q-1' });
        expect(response.gender?.[0]?.code).toBe('male');
        expect(response.ageRange).toEqual({ min: 18, max: 80 });
    });
});

describe('query directory client', () => {
    it('creates a local session without criteria', async () => {
        const client = createFakeClient({ handlers: { 'POST /mtb/queries': () => ({ ...query, criteria: undefined }) } });

        await client.query.create('mtb', { mode: { code: 'local' } });
        expect(client.requests[0]).toMatchObject({ method: 'POST', body: { mode: { code: 'local' } } });
        expect(new URL(client.requests[0]!.url).pathname).toBe('/mtb/queries');
    });

    it('sends an unconfirmed pseudonym only in the POST body', async () => {
        const client = createFakeClient();

        await client.query.lookupPatient('rd', 'session', 'ZZ-SENTINEL-4711/?');

        const request = client.requests[0]!;

        expect(request.method).toBe('POST');
        expect(request.body).toEqual({ id: 'ZZ-SENTINEL-4711/?' });
        expect(new URL(request.url).pathname).toBe('/rd/queries/session/patient-directory:lookup');
        expect(request.url).not.toContain('ZZ-SENTINEL');
        expect(new URL(request.url).search).toBe('');
    });

    it.each([true, false])('sends optional exact mode %s only in the lookup body', async (exact) => {
        const client = createFakeClient();

        await client.query.lookupPatient('mtb', 'session', 'Case #1', exact);
        expect(client.requests[0]?.body).toEqual({ id: 'Case #1', exact });
        expect(client.requests[0]?.method).toBe('POST');
        expect(new URL(client.requests[0]!.url).search).toBe('');
        expect(new URL(client.requests[0]!.url).pathname).toBe('/mtb/queries/session/patient-directory:lookup');
    });

    it.each(['id', '-id', 'age', '-age', 'mainDiagnosis', '-mainDiagnosis', 'lastBoardDecision', '-lastBoardDecision'])('serializes paging and sort %s', async (sort) => {
        const client = createFakeClient();

        await client.query.getPatientDirectory('mtb', 'session', {
            offset: 100,
            limit: 50,
            sort: { [sort.replace(/^-/, '')]: sort.startsWith('-') ? 'desc' : 'asc' },
        });

        const request = client.requests[0]!;
        const url = new URL(request.url);

        expect(request.method).toBe('GET');
        expect(url.pathname).toBe('/mtb/queries/session/patient-directory');
        expect(Object.fromEntries(url.searchParams)).toEqual({
            offset: '100',
            limit: '50',
            sort,
        });
    });
});
