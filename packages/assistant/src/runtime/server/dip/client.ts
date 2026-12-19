import { DipError } from '../errors';
import type { IDipClient, IDipClientOptions, IDipRequestOptions } from '../types';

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
            throw new DipError(0, `Refusing non-relative DIP path: ${path}`);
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
            throw new DipError(0, timeout.aborted ? `DIP API timeout after ${options.timeoutMs} ms` : String(e));
        }

        const text = await response.text();

        if (!response.ok) {
            throw new DipError(response.status, errorMessage(response.status, text));
        }

        return (text ? JSON.parse(text) : undefined) as T;
    };

    return {
        get: (path, opts) => request('GET', path, undefined, opts),
        post: (path, body, opts) => request('POST', path, body, opts),
        put: (path, body, opts) => request('PUT', path, body, opts),
        delete: (path, opts) => request('DELETE', path, undefined, opts),
    };
}
