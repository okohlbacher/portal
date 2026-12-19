import { DipError } from '../errors';
import type { IDipClient, IDipClientOptions, IDipRequestOptions } from '../types';

/** Start of the message of the DipError for a path the client refuses to send. */
export const REFUSED_PATH_MESSAGE = 'Refusing non-relative DIP path';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PATIENT_SEGMENTS = /(patient-(?:record|directory)[^/\s]*)\/\S*/gi;
/** Routes whose path or body names a patient; the gateway may quote it in its error text. */
const PATIENT_ROUTE = /patient-(?:record|directory)|similarity/i;

/** Removes UUIDs and every path segment after `patient-record` or `patient-directory`, for log lines. */
export function redactDipText(text: string): string {
    return text.replace(PATIENT_SEGMENTS, '$1/<redacted>').replace(UUID, '<id>');
}

function errorMessage(status: number, text: string) {
    try {
        const body = JSON.parse(text);

        if (Array.isArray(body?.issues)) {
            return body.issues.map((issue: { details?: string }) => issue.details).filter(Boolean).join('; ');
        }

        if (typeof body?.message === 'string') {
            return body.message;
        }
    } catch {
        // the gateway answers 403 with an empty body, and proxies may answer HTML
    }

    return text.slice(0, 200) || `HTTP ${status}`;
}

export function createDipClient(options: IDipClientOptions): IDipClient {
    const doFetch = options.fetch ?? fetch;

    const request = async <T>(method: string, path: string, body: unknown, opts: IDipRequestOptions = {}): Promise<T> => {
        if (/^[a-z]+:|^\/\/|\.\./i.test(path)) {
            throw new DipError(0, `${REFUSED_PATH_MESSAGE}: ${redactDipText(path)}`);
        }

        const url = new URL(path.replace(/^\//, ''), options.baseURL);

        for (const [key, value] of Object.entries(opts.query ?? {})) {
            if (value !== undefined) {
                url.searchParams.set(key, String(value));
            }
        }

        const timeout = AbortSignal.timeout(options.timeoutMs);
        const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

        let response: Response;

        try {
            response = await doFetch(url, {
                method,
                headers: {
                    accept: 'application/json',
                    authorization: `Bearer ${options.token}`,
                    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
                },
                body: body === undefined ? undefined : JSON.stringify(body),
                redirect: 'manual',
                signal,
            });
        } catch (e) {
            throw new DipError(0, timeout.aborted ? `DIP API timeout after ${options.timeoutMs} ms` : redactDipText(String(e)));
        }

        const text = await response.text();

        if (!response.ok) {
            throw new DipError(
                response.status,
                PATIENT_ROUTE.test(path) ? `HTTP ${response.status}` : redactDipText(errorMessage(response.status, text)),
            );
        }

        try {
            return (text ? JSON.parse(text) : undefined) as T;
        } catch {
            // The parser's message quotes the body, which can hold patient data; it must not reach the log.
            throw new DipError(502, 'DIP API answered with a body that is not JSON');
        }
    };

    return {
        get: (path, opts) => request('GET', path, undefined, opts),
        post: (path, body, opts) => request('POST', path, body, opts),
        put: (path, body, opts) => request('PUT', path, body, opts),
        delete: (path, opts) => request('DELETE', path, undefined, opts),
    };
}
