import type {
    IQueryAPI,
    QueryBase,
    QueryPatientDirectory,
    ResourceCollectionLoadMeta,
} from '@dnpm-dip/http-kit';
import { isClientError } from 'hapic';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { injectHTTPClient } from '../../core';
import type { PatientDirectorySession } from './types';
import { useQuerySessionStore } from '../query-session';

export const usePatientDirectoryStore = defineStore('patientDirectory', () => {
    const api = injectHTTPClient().query;
    const tracker = useQuerySessionStore();
    const sessions = ref<Record<string, PatientDirectorySession | null>>({});
    const pending = new Map<string, Promise<QueryBase | null>>();
    let generation = 0;

    function remember(uc: string, session: QueryBase | null, version: number) {
        if (version !== generation) {
            throw new Error('Session reset');
        }

        const previous = sessions.value[uc];

        sessions.value[uc] = session ? {
            queryId: session.id,
            submittedAt: previous?.queryId === session.id ? previous.submittedAt : new Date().toISOString(),
        } : null;

        if (session && typeof window !== 'undefined') {
            tracker.setUseCase(uc);
            tracker.track(session);
        } else if (previous?.queryId === tracker.session?.id) {
            tracker.unTrack();
        }

        return session;
    }

    async function create(uc: string, client: IQueryAPI, version: number) {
        try {
            return remember(uc, await client.create(uc, { mode: { code: 'local' } }), version);
        } catch (error) {
            if (isClientError(error) && error.response?.status === 404) {
                return remember(uc, null, version);
            }

            throw error;
        }
    }

    async function ensureSession(uc: string, client: IQueryAPI = api, renew = false): Promise<QueryBase | null> {
        const running = pending.get(uc);

        if (running) {
            const previousId = sessions.value[uc]?.queryId;
            const session = await running;

            return renew && session && session.id === previousId ? ensureSession(uc, client, true) : session;
        }

        const version = generation;
        const task = (async () => {
            const held = sessions.value[uc];

            if (held && !renew) {
                try {
                    const session = await client.getOne(uc, held.queryId);

                    if (session.mode.code === 'local' && session.criteria == null) {
                        return remember(uc, session, version);
                    }
                } catch (error) {
                    if (!isClientError(error) || ![403, 404].includes(error.response?.status ?? 0)) {
                        throw error;
                    }
                }
            }

            return create(uc, client, version);
        })();

        pending.set(uc, task);

        try {
            return await task;
        } finally {
            if (pending.get(uc) === task) {
                pending.delete(uc);
            }
        }
    }

    async function run(uc: string, client: IQueryAPI, call: (id: string) => Promise<QueryPatientDirectory>) {
        let session = await ensureSession(uc, client);

        if (!session) {
            return { entries: [], size: 0 };
        }

        try {
            return await call(session.id);
        } catch (error) {
            if (!isClientError(error) || error.response?.status !== 404) {
                throw error;
            }

            session = await ensureSession(uc, client, true);

            return session ? call(session.id) : { entries: [], size: 0 };
        }
    }

    function getDirectory(uc: string, meta: ResourceCollectionLoadMeta, client: IQueryAPI = api) {
        return run(uc, client, (id) => client.getPatientDirectory(uc, id, meta));
    }

    async function lookupPatient(uc: string, patientId: string, client: IQueryAPI = api, exact?: boolean) {
        const held = sessions.value[uc];
        const stale = !!held && Date.now() - Date.parse(held.submittedAt) > 60_000;
        const session = await ensureSession(uc, client, stale);

        return session ? client.lookupPatient(uc, session.id, patientId, exact) : { entries: [], size: 0 };
    }

    function reset() {
        const isTracked = Object.values(sessions.value).some((session) => session?.queryId === tracker.session?.id);

        if (isTracked) {
            tracker.unTrack();
        }

        generation++;
        pending.clear();
        sessions.value = {};
    }

    return {
        sessions,
        ensureSession,
        getDirectory,
        lookupPatient,
        reset,
    };
});
