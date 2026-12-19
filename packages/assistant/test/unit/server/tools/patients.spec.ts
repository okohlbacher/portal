// @vitest-environment node
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import mtbRecord from '../../../fixtures/mtb/patient-record.json';
import rdRecord from '../../../fixtures/rd/patient-record.json';
import { shortId, summarizeRecord } from '../../../../src/runtime/server/dip/patients';
import { DipError, ToolError } from '../../../../src/runtime/server/errors';
import { createFindPatientTool, createPatientRecordTool, createSimilarPatientsTool } from '../../../../src/runtime/server/tools/patients';
import { createToolContext } from './context';
import { createFakeDip } from './fake';

const PSEUDONYM = '0006a8c9-7718-54b1-a878-2c96205a6499';
/** The gateway's code; deliberately not shortId(PSEUDONYM) (2DZWYQ), so a recomputed code would show. */
const GATEWAY_CODE = 'K4M2PQ';
const MINUTE = 60 * 1000;

function entry(id: string, extra: Record<string, unknown> = {}) {
    return {
        id,
        gender: { code: 'male', display: 'Männlich' },
        age: { value: 42, unit: 'Years' },
        vitalStatus: { code: 'alive', display: 'Lebend' },
        mainDiagnosis: { code: 'C64', display: 'Niere' },
        lastBoardDecision: '2026-01-31',
        shortId: GATEWAY_CODE,
        shortIdShared: false,
        ...extra,
    };
}

/** A fake DIP whose sessions are s1, s2, ...; the lookup answers with `hits(queryId)`. */
function directory(hits: (queryId: string) => unknown = () => ({ size: 1, entries: [entry(PSEUDONYM)] })) {
    let sessions = 0;

    return createFakeDip(({ method, path }) => {
        if (method === 'POST' && path === 'mtb/queries') {
            sessions += 1;

            return { id: `s${sessions}` };
        }

        if (method === 'DELETE') {
            return undefined;
        }

        return hits(path.split('/')[2]!);
    });
}

function trace(calls: { method: string; path: string }[]) {
    return calls.map((c) => `${c.method} ${c.path}`);
}

afterEach(() => {
    vi.useRealTimers();
});

describe('shortId', () => {
    it('matches the gateway test vectors', () => {
        expect(shortId('')).toBe('0HS7E7');
        expect(shortId('a')).toBe('J0RA9F');
        expect(shortId('4d593b1e-c778-4f06-b6ef-94617c3111a1')).toBe('55SCMN');
        expect(shortId('4D593B1E-C778-4F06-B6EF-94617C3111A1')).toBe('55SCMN');
        expect(shortId('cde81efe-b853-5e23-beff-015b38ff99aa')).toBe('9HB60T');
        expect(shortId('Ärztin')).toBe('NAS3G1');
    });
});

describe('summarizeRecord', () => {
    it('keeps the clinical content of an MTB record and drops ids and the pseudonym', () => {
        const summary = summarizeRecord('mtb', mtbRecord);
        const text = JSON.stringify(summary);

        expect(summary.diagnoses[0]).toMatchObject({ code: 'Bösartige Neubildung der Niere, ausgenommen Nierenbecken (C64)', main: true });
        expect(summary.ngs[0].snv).toContainEqual(expect.objectContaining({ gene: 'TP53', change: 'p.Cys135Phe' }));
        expect(summary.ngs[0].tmb).toMatchObject({ value: 4.89, unit: 'mut/Mb' });
        expect(summary.carePlans[0].medications[0]).toMatchObject({
            priority: '1',
            drugs: 'Everolimus (L01EG02)',
            evidence: 'm1B',
            variants: ['SNV VHL p.Ser183Ter'],
        });
        expect(text).not.toContain(PSEUDONYM);
        expect(text).not.toContain('"id"');
        expect(text.length).toBeLessThan(8192);
    });

    it('summarises an RD record with diagnoses, HPO terms and variants', () => {
        const summary = summarizeRecord('rd', rdRecord);
        const text = JSON.stringify(summary);

        expect(summary.diagnoses[0]).toMatchObject({ codes: ['Q87.5'], verificationStatus: 'unconfirmed' });
        expect(summary.hpoTerms).toContain('Delayed speech and language development (HP:0000750)');
        expect(summary.ngs[0].smallVariants[0]).toMatchObject({ genes: 'KMT2D', acmgClass: '3' });
        expect(text).not.toContain('0007fd6b');
    });
});

describe('find_patient', () => {
    it('looks the code up in a local query without criteria and hides the pseudonym behind a handle', async () => {
        const { dip, calls } = createFakeDip(({ method, path }) => {
            if (method === 'POST' && path === 'mtb/queries') {
                return { id: 'session-1' };
            }

            return { size: 1, entries: [entry(PSEUDONYM, { managingSite: { code: 'UKT', display: 'Tübingen' } })] };
        });
        const {
            ctx, 
            emitted, 
            accesses, 
        } = createToolContext(dip);
        const result = await createFindPatientTool().run(ctx, { id: '2dzwyq' }) as Record<string, any>;

        expect(calls.map((c) => [c.method, c.path, c.body])).toEqual([
            ['POST', 'mtb/queries', { mode: { code: 'local' } }],
            ['POST', 'mtb/queries/session-1/patient-directory:lookup', { id: '2dzwyq' }],
        ]);
        expect(accesses).toEqual([{
            tool: 'find_patient', 
            patients: [], 
            lookup: '2dzwyq', 
        }]);
        expect(result).toMatchObject({
            matches: 1,
            patients: [{
                patient: 'p1', 
                shortId: GATEWAY_CODE, 
                age: 42, 
                mainDiagnosis: 'Niere (C64)', 
                managingSite: 'Tübingen',
            }], 
        });
        expect(result.note).toBeUndefined();
        expect(JSON.stringify(result)).not.toContain(PSEUDONYM);
        expect(JSON.stringify(emitted)).not.toContain(PSEUDONYM);
        expect(emitted[0]).toMatchObject({ type: 'result', card: { kind: 'table', rows: [[GATEWAY_CODE, 'Männlich', 42, 'Niere (C64)', '2026-01-31']] } });
        expect(ctx.state.patients?.p1).toEqual({
            handle: 'p1',
            id: PSEUDONYM,
            shortId: GATEWAY_CODE,
            foundInTurn: 1,
            // Number-check evidence for later turns, without handle and pseudonym.
            facts: {
                directory: {
                    sex: 'Männlich',
                    age: 42,
                    vitalStatus: 'Lebend',
                    mainDiagnosis: 'Niere (C64)',
                    lastBoardDecision: '2026-01-31',
                    managingSite: 'Tübingen',
                },
            },
        });
    });

    it('marks every patient of a shared code ambiguous, so none can be read before the user chose', async () => {
        const { dip, calls } = createFakeDip(({ method, path }) => {
            if (path.endsWith('queries')) {
                return { id: 's' };
            }

            if (method === 'GET') {
                return mtbRecord;
            }

            return {
                size: 2,
                entries: [
                    entry('a-1', { shortIdShared: true }),
                    entry('b-2', {
                        shortIdShared: true,
                        gender: { code: 'female', display: 'Weiblich' },
                        age: { value: 67, unit: 'Years' },
                    }),
                ],
            };
        });
        const { ctx, accesses } = createToolContext(dip);
        const result = await createFindPatientTool().run(ctx, { id: GATEWAY_CODE }) as Record<string, any>;

        expect(result.patients).toMatchObject([
            {
                patient: 'p1', 
                shortId: GATEWAY_CODE, 
                sex: 'Männlich', 
                age: 42, 
            },
            {
                patient: 'p2', 
                shortId: GATEWAY_CODE, 
                sex: 'Weiblich', 
                age: 67, 
            },
        ]);
        expect(result.note).toContain('ask which one is meant');
        expect(ctx.state.patients?.p1).toMatchObject({ ambiguous: true, foundInTurn: 1 });
        expect(ctx.state.patients?.p2).toMatchObject({ ambiguous: true, foundInTurn: 1 });

        const before = calls.length;

        await expect(createPatientRecordTool().run(ctx, { patient: 'p2' })).rejects.toThrow(/Ask the user which one is meant/);
        await expect(createSimilarPatientsTool().run(ctx, { patient: 'p1' })).rejects.toThrow(/Ask the user which one is meant/);
        expect(calls).toHaveLength(before);
        expect(accesses.map((a) => a.tool)).toEqual(['find_patient']);

        // The user answered; the next turn may read the chosen patient.
        ctx.state.turn = 2;

        const record = await createPatientRecordTool().run(ctx, { patient: 'p2' }) as Record<string, any>;

        expect(record).toMatchObject({ patient: 'p2', shortId: GATEWAY_CODE });
        expect(calls.at(-1)).toMatchObject({ method: 'GET', path: 'mtb/queries/s/patient-record/b-2' });
    });

    it('keeps the turn of an ambiguity when the same code is looked up again, and clears it on a single hit', async () => {
        let size = 2;
        const { dip } = createFakeDip(({ path }) => (path.endsWith('queries') ?
            { id: 's' } :
            { size, entries: [entry('a-1'), entry('b-2')].slice(0, size) }));
        const { ctx } = createToolContext(dip);
        const tool = createFindPatientTool();

        await tool.run(ctx, { id: GATEWAY_CODE });
        ctx.state.turn = 2;
        await tool.run(ctx, { id: GATEWAY_CODE });

        expect(ctx.state.patients?.p1).toMatchObject({ ambiguous: true, foundInTurn: 1 });

        size = 1;
        await tool.run(ctx, { id: 'a-1-full-pseudonym' });

        expect(ctx.state.patients?.p1?.ambiguous).toBeUndefined();
        expect(ctx.state.patients?.p2?.ambiguous).toBe(true);
    });

    it('does not let a pseudonym from a record note open another patient', async () => {
        const other = 'PSN-4711-ab';
        const record = {
            ...mtbRecord,
            diagnoses: [{
                ...mtbRecord.diagnoses[0],
                notes: [`Re-Vorstellung, vgl. Fall ${other} (Fr. M., Station 3)`, 'Fallnummer 12345, PID A-98765'],
            }],
        };
        const { dip, calls } = createFakeDip(({
            method, 
            path, 
            body, 
        }) => {
            if (method === 'POST' && path === 'mtb/queries') {
                return { id: 's' };
            }

            if (path.endsWith('patient-directory:lookup')) {
                const { id } = body as { id: string };

                return id === GATEWAY_CODE || id === other ?
                    { size: 1, entries: [entry(id === other ? other : PSEUDONYM)] } :
                    { size: 0, entries: [] };
            }

            return record;
        });
        const { ctx, accesses } = createToolContext(dip);
        const message = `Fasse ${GATEWAY_CODE} zusammen.`;

        ctx.userWrote = (text) => message.toLowerCase().includes(text.trim().toLowerCase());

        await createFindPatientTool().run(ctx, { id: GATEWAY_CODE });

        const summary = await createPatientRecordTool().run(ctx, { patient: 'p1' }) as Record<string, any>;
        const notes = JSON.stringify(summary.diagnoses[0].notesUntrusted);

        expect(notes).toContain('Re-Vorstellung');
        expect(notes).not.toContain(other);
        expect(notes).not.toMatch(/12345|98765/);

        const before = calls.length;

        await expect(createFindPatientTool().run(ctx, { id: other })).rejects.toThrow(/that the user wrote/);
        expect(calls).toHaveLength(before);
        expect(accesses.map((a) => a.tool)).toEqual(['find_patient', 'get_patient_record']);
        expect(Object.keys(ctx.state.patients ?? {})).toEqual(['p1']);
    });

    it('looks up again the short code of a patient a tool returned, and nothing when no user text is wired', async () => {
        const { dip, calls } = directory();
        const { ctx } = createToolContext(dip);

        ctx.userWrote = () => false;
        ctx.state.patients = {
            p1: {
                handle: 'p1',
                id: PSEUDONYM,
                shortId: GATEWAY_CODE,
            },
        };

        await expect(createFindPatientTool().run(ctx, { id: GATEWAY_CODE.toLowerCase() })).resolves.toMatchObject({ matches: 1 });
        await expect(createFindPatientTool().run(ctx, { id: 'ZZZZZZ' })).rejects.toThrow(ToolError);

        ctx.userWrote = undefined;

        await expect(createFindPatientTool().run(ctx, { id: 'ZZZZZZ' })).rejects.toThrow(/that the user wrote/);
        expect(trace(calls).filter((c) => c.endsWith(':lookup'))).toHaveLength(1);
    });

    it('reads nothing when the access line cannot be written or no access log is wired', async () => {
        const tool = createFindPatientTool();
        const { dip, calls } = directory();
        const { ctx } = createToolContext(dip);

        ctx.access = async () => {
            throw new Error('EROFS: read-only file system');
        };

        await expect(tool.run(ctx, { id: 'x' })).rejects.toThrow(/access log could not be written/);

        ctx.access = undefined;

        await expect(tool.run(ctx, { id: 'x' })).rejects.toThrow(ToolError);
        expect(calls).toEqual([]);
    });

    it('renews an expired session once, deletes the old one and reports a refused permission', async () => {
        let sessions = 0;
        const { dip, calls } = createFakeDip(({ method, path }) => {
            if (path === 'mtb/queries') {
                sessions += 1;

                return { id: `s${sessions}` };
            }

            if (method === 'POST' && path === 'mtb/queries/s1/patient-directory:lookup' && calls.length > 2) {
                throw new DipError(404, 'Invalid Query ID, your query session probably timed out');
            }

            return { size: 0, entries: [] };
        });
        const { ctx } = createToolContext(dip);
        const tool = createFindPatientTool();

        await tool.run(ctx, { id: 'x' });
        await tool.run(ctx, { id: 'y' });

        expect(trace(calls)).toEqual([
            'POST mtb/queries',
            'POST mtb/queries/s1/patient-directory:lookup',
            'POST mtb/queries/s1/patient-directory:lookup',
            'POST mtb/queries',
            'DELETE mtb/queries/s1',
            'POST mtb/queries/s2/patient-directory:lookup',
        ]);

        const refused = createFakeDip(({ path }) => {
            if (path === 'mtb/queries') {
                return { id: 's' };
            }

            throw new DipError(403, 'Forbidden');
        });

        await expect(tool.run(createToolContext(refused.dip).ctx, { id: 'x' })).rejects.toThrow(ToolError);
    });

    it('renews an idle session, and a used one after five minutes', async () => {
        vi.useFakeTimers();

        const { dip, calls } = directory();
        const { ctx } = createToolContext(dip);
        const tool = createFindPatientTool();

        await tool.run(ctx, { id: 'x' });
        vi.advanceTimersByTime(9 * MINUTE);
        await tool.run(ctx, { id: 'x' });

        expect(trace(calls)).toEqual([
            'POST mtb/queries',
            'POST mtb/queries/s1/patient-directory:lookup',
            'POST mtb/queries',
            'DELETE mtb/queries/s1',
            'POST mtb/queries/s2/patient-directory:lookup',
        ]);

        calls.length = 0;

        // s2 is used every two minutes, yet replaced once it is older than five minutes.
        for (let i = 0; i < 3; i++) {
            vi.advanceTimersByTime(2 * MINUTE);
            await tool.run(ctx, { id: 'x' });
        }

        expect(trace(calls)).toEqual([
            'POST mtb/queries/s2/patient-directory:lookup',
            'POST mtb/queries/s2/patient-directory:lookup',
            'POST mtb/queries',
            'DELETE mtb/queries/s2',
            'POST mtb/queries/s3/patient-directory:lookup',
        ]);
    });

    it('retries a miss once on a fresh session when the session is older than a minute', async () => {
        vi.useFakeTimers();

        // The patient was uploaded after s1 was opened.
        const { dip, calls } = directory((queryId) => (queryId === 's1' ?
            { size: 0, entries: [] } :
            { size: 1, entries: [entry(PSEUDONYM)] }));
        const { ctx } = createToolContext(dip);
        const tool = createFindPatientTool();

        expect(await tool.run(ctx, { id: 'x' })).toMatchObject({ matches: 0 });
        vi.advanceTimersByTime(30 * 1000);
        expect(await tool.run(ctx, { id: 'x' })).toMatchObject({ matches: 0 });
        expect(trace(calls)).toEqual([
            'POST mtb/queries',
            'POST mtb/queries/s1/patient-directory:lookup',
            'POST mtb/queries/s1/patient-directory:lookup',
        ]);

        vi.advanceTimersByTime(MINUTE);

        expect(await tool.run(ctx, { id: 'x' })).toMatchObject({ matches: 1 });
        expect(trace(calls).slice(3)).toEqual([
            'POST mtb/queries/s1/patient-directory:lookup',
            'POST mtb/queries',
            'DELETE mtb/queries/s1',
            'POST mtb/queries/s2/patient-directory:lookup',
        ]);
    });
});

describe('get_patient_record', () => {
    it('reads only patients a tool returned, by their pseudonym, URL-encoded, after the access line', async () => {
        const { dip, calls } = createFakeDip(({ method }) => (method === 'POST' ? { id: 'q 1' } : mtbRecord));
        const { ctx } = createToolContext(dip);
        const tool = createPatientRecordTool();

        ctx.access = async (record) => {
            calls.push({
                method: 'ACCESS',
                path: record.tool,
                options: {},
                body: record.patients.map((ref) => ref.handle),
            });
        };

        await expect(tool.run(ctx, { patient: 'p1' })).rejects.toThrow(/Call find_patient first/);
        expect(calls).toHaveLength(0);

        ctx.state.patients = {
            p1: {
                handle: 'p1',
                id: 'PSN/Case #1',
                shortId: 'ABCDEF',
            },
        };

        const result = await tool.run(ctx, { patient: 'p1' }) as Record<string, any>;

        expect(calls.map((c) => [c.method, c.path])).toEqual([
            ['ACCESS', 'get_patient_record'],
            ['POST', 'mtb/queries'],
            ['GET', 'mtb/queries/q 1/patient-record/PSN%2FCase%20%231'],
        ]);
        expect(calls[0]?.body).toEqual(['p1']);
        expect(result).toMatchObject({ patient: 'p1', shortId: 'ABCDEF' });
        expect(result.carePlans).toBeDefined();
        expect(tool.summarize?.(result)).toBe('Akte ABCDEF');
        // Kept as number-check evidence for later turns.
        expect(ctx.state.patients.p1?.facts).toEqual({ record: summarizeRecord('mtb', mtbRecord) });
        expect(JSON.stringify(ctx.state.patients.p1?.facts)).not.toContain('PSN/Case');
    });

    it('keeps the directory facts beside the record summary', async () => {
        const { dip } = directory();
        const { ctx } = createToolContext(dip);

        await createFindPatientTool().run(ctx, { id: GATEWAY_CODE });

        ctx.dip = createFakeDip(() => mtbRecord).dip;
        await createPatientRecordTool().run(ctx, { patient: 'p1' });

        expect(ctx.state.patients?.p1?.facts).toEqual({
            directory: expect.objectContaining({ age: 42, lastBoardDecision: '2026-01-31' }),
            record: summarizeRecord('mtb', mtbRecord),
        });
    });

    it('does not read when the access line fails', async () => {
        const { dip, calls } = createFakeDip(() => mtbRecord);
        const { ctx } = createToolContext(dip);

        ctx.state.patients = {
            p1: {
                handle: 'p1', 
                id: PSEUDONYM, 
                shortId: GATEWAY_CODE, 
            }, 
        };
        ctx.access = () => Promise.reject(new Error('ENOSPC'));

        await expect(createPatientRecordTool().run(ctx, { patient: 'p1' })).rejects.toThrow(/access log could not be written/);
        expect(calls).toEqual([]);
        expect(ctx.state.patients.p1?.facts).toBeUndefined();
    });

    it('keeps a valid session when the patient is not in it, and reopens only a session DIP has dropped', async () => {
        const notInQuery = createFakeDip(({ method, path }) => {
            if (method === 'GET' && path === 'mtb/queries/s1') {
                return { id: 's1' };
            }

            throw new DipError(404, 'Invalid Query ID or Patient ID');
        });
        const { ctx } = createToolContext(notInQuery.dip);

        ctx.state.patients = {
            p1: {
                handle: 'p1', 
                id: 'gone', 
                shortId: GATEWAY_CODE, 
            }, 
        };
        ctx.state.careSession = { queryId: 's1', openedAt: Date.now() };

        await expect(createPatientRecordTool().run(ctx, { patient: 'p1' })).rejects.toThrow(/not available in the local data/);
        expect(trace(notInQuery.calls)).toEqual([
            'GET mtb/queries/s1/patient-record/gone',
            'GET mtb/queries/s1',
        ]);
        expect(ctx.state.careSession).toMatchObject({ queryId: 's1' });

        const expired = createFakeDip(({ method, path }) => {
            if (method === 'POST') {
                return { id: 's2' };
            }

            if (path.startsWith('mtb/queries/s1')) {
                throw new DipError(404, 'Invalid Query ID');
            }

            return method === 'GET' ? mtbRecord : undefined;
        });

        ctx.dip = expired.dip;

        await expect(createPatientRecordTool().run(ctx, { patient: 'p1' })).resolves.toMatchObject({ patient: 'p1' });
        expect(trace(expired.calls)).toEqual([
            'GET mtb/queries/s1/patient-record/gone',
            'GET mtb/queries/s1',
            'POST mtb/queries',
            'DELETE mtb/queries/s1',
            'GET mtb/queries/s2/patient-record/gone',
        ]);
    });
});

describe('find_similar_patients', () => {
    it('runs a standard similarity search and gives each similar patient a handle', async () => {
        const { dip, calls } = createFakeDip(() => ({
            counts: { checked: 100, eligible: 80 },
            results: [
                {
                    patientId: PSEUDONYM,
                    rank: 0,
                    label: 'HIGH',
                    S: 1,
                },
                {
                    patientId: 'other-1',
                    rank: 1,
                    label: 'HIGH',
                    S: 0.66812,
                    C: 1,
                    rowItems: { notes: [{ text: 'Gleiche Variante KRAS G12C', tone: 'INFO' }] },
                    modalities: [{
                        rowItems: {
                            matches: [{
                                display: 'KRAS G12C', 
                                relation: 'gleiche Variante', 
                                tone: 'EXACT', 
                            }], 
                        }, 
                    }],
                    summary: {
                        ageYears: 61,
                        sex: 'female',
                        mainDiagnosis: { code: 'C34.3', display: 'Lunge' },
                        lastRecommendation: {
                            issuedOn: '2025-03-10', 
                            medications: [{ code: 'L01XX73', display: 'Sotorasib' }], 
                            levelOfEvidence: 'm1A', 
                        },
                        bestResponse: { response: { code: 'PR', display: 'partielle Remission' }, date: '2025-07-02' },
                        genes: null,
                    },
                },
            ],
        }));
        const {
            ctx, 
            emitted, 
            accesses, 
        } = createToolContext(dip);

        ctx.state.patients = {
            p1: {
                handle: 'p1',
                id: PSEUDONYM,
                shortId: '2DZWYQ',
            },
        };
        ctx.state.nextPatient = 2;

        const result = await createSimilarPatientsTool().run(ctx, { patient: 'p1' }) as Record<string, any>;

        expect(accesses).toEqual([{ tool: 'find_similar_patients', patients: [ctx.state.patients.p1] }]);

        expect(calls[0]).toMatchObject({
            method: 'POST',
            path: 'mtb/similarity/searches',
            body: {
                contract: 'v0.3',
                useCase: 'MTB',
                indexPatientId: PSEUDONYM,
                parameters: { measure: 'STANDARD' },
                limit: 10,
            },
        });
        expect(result.patients).toEqual([{
            patient: 'p2',
            shortId: shortId('other-1'),
            rank: 1,
            similarity: 'hoch',
            score: 0.668,
            coverage: 1,
            reasons: ['Gleiche Variante KRAS G12C'],
            matches: ['KRAS G12C: gleiche Variante'],
            summary: {
                age: 61,
                sex: 'female',
                mainDiagnosis: 'Lunge (C34.3)',
                lastRecommendation: {
                    issuedOn: '2025-03-10', 
                    drugs: 'Sotorasib (L01XX73)', 
                    evidence: 'm1A', 
                },
                bestResponse: 'partielle Remission (PR) (2025-07-02)',
            },
        }]);
        expect(JSON.stringify([result, emitted])).not.toContain('other-1');
        expect(ctx.state.patients.p2?.id).toBe('other-1');
    });

    it('explains warnings with their items and leaves out missing match parts', async () => {
        const { dip } = createFakeDip(() => ({
            results: [{
                patientId: 'other-1',
                rank: 1,
                label: 'MEDIUM',
                modalities: [{
                    rowItems: {
                        matches: [
                            { display: 'KRAS G12C', relation: null },
                            { display: null, relation: 'gleiche Diagnose' },
                            { display: null, relation: null },
                        ],
                    },
                }],
            }],
            warnings: [
                {
                    code: 'UNKNOWN_TERMS', 
                    text: 'Unbekannte HPO-Terme', 
                    items: ['HP:9999999', 'HP:8888888'], 
                },
                {
                    code: 'NO_SCORED_VARIANTS', 
                    text: 'Keine bewerteten Varianten', 
                    items: [], 
                },
                {
                    code: 'LABEL_RULE_RELAXED', 
                    text: null, 
                    items: null, 
                },
            ],
        }));
        const { ctx } = createToolContext(dip);

        ctx.state.patients = {
            p1: {
                handle: 'p1', 
                id: PSEUDONYM, 
                shortId: '2DZWYQ', 
            }, 
        };

        const result = await createSimilarPatientsTool().run(ctx, { patient: 'p1' }) as Record<string, any>;

        expect(result.warnings).toEqual([
            'Unbekannte HPO-Terme: HP:9999999, HP:8888888',
            'Keine bewerteten Varianten',
            'LABEL_RULE_RELAXED',
        ]);
        expect(result.patients[0].matches).toEqual(['KRAS G12C', 'gleiche Diagnose']);
        expect(JSON.stringify(result)).not.toContain('null');
    });

    it('leaves out the lowest ranks of a long result instead of letting the loop halve it, and keeps facts', async () => {
        const rows = Array.from({ length: 20 }, (_, i) => ({
            patientId: `other-${i + 1}`,
            rank: i + 1,
            label: 'MEDIUM',
            S: 0.5,
            C: 0.9,
            rowItems: { notes: [{ text: `Gemeinsame Merkmale ${'x'.repeat(200)}` }] },
            modalities: [{ rowItems: { matches: Array.from({ length: 8 }, (__, j) => ({ display: `GEN${j}`, relation: 'gleiche Variante' })) } }],
            summary: { ageYears: 40 + i, mainDiagnosis: { code: 'C34.1', display: 'Oberlappen' } },
        }));
        const { dip } = createFakeDip(() => ({ counts: { checked: 500, eligible: 400 }, results: rows }));
        const { ctx, emitted } = createToolContext(dip);

        ctx.state.patients = {
            p1: {
                handle: 'p1',
                id: PSEUDONYM,
                shortId: '2DZWYQ',
            },
        };
        ctx.state.nextPatient = 2;

        const result = await createSimilarPatientsTool().run(ctx, { patient: 'p1', limit: 20 }) as Record<string, any>;
        const kept = result.patients.length;

        expect(Buffer.byteLength(JSON.stringify(result), 'utf8')).toBeLessThanOrEqual(8000);
        expect(kept).toBeGreaterThan(0);
        expect(kept).toBeLessThan(20);
        expect(result).toMatchObject({ returned: kept, omitted: 20 - kept });
        expect(result.patients.map((p: { rank: number }) => p.rank)).toEqual(rows.slice(0, kept).map((row) => row.rank));
        // Only the patients the model sees get a handle, and the card shows the same ones.
        expect(Object.keys(ctx.state.patients)).toHaveLength(kept + 1);
        expect(emitted[0]).toMatchObject({ card: { note: expect.stringContaining(`${20 - kept} weitere`) } });
        expect((emitted[0] as { card: { rows: unknown[] } }).card.rows).toHaveLength(kept);
        expect(ctx.state.patients.p2?.facts).toMatchObject({
            similarity: {
                rank: 1, 
                score: 0.5, 
                summary: { age: 40 }, 
            }, 
        });
    });

    it('explains a disabled feature or an index that is not ready', async () => {
        const tool = createSimilarPatientsTool();

        for (const [status, message] of [[404, /not available/], [503, /still being built/]] as const) {
            const { dip } = createFakeDip(() => {
                throw new DipError(status, 'x');
            });
            const { ctx } = createToolContext(dip);

            ctx.state.patients = {
                p1: {
                    handle: 'p1',
                    id: 'a',
                    shortId: 'J0RA9F',
                },
            };

            await expect(tool.run(ctx, { patient: 'p1' })).rejects.toThrow(message);
        }
    });
});
