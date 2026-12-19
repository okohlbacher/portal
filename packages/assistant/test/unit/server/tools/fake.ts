import type { IDipClient, IDipRequestOptions } from '../../../../src/runtime/server/types';

interface IFakeCall {
    method: string;
    path: string;
    options: IDipRequestOptions;
    body?: unknown;
}

export function createFakeDip(handler: (call: IFakeCall) => unknown | Promise<unknown>) {
    const calls: IFakeCall[] = [];
    const request = async <T>(method: string, path: string, options: IDipRequestOptions, body?: unknown): Promise<T> => {
        const call: IFakeCall = {
            method, 
            path, 
            options, 
            ...(body === undefined ? {} : { body }), 
        };

        calls.push(call);

        return await handler(call) as T;
    };

    const dip: IDipClient = {
        get: <T>(path: string, options: IDipRequestOptions = {}) => request<T>('GET', path, options),
        post: <T>(path: string, body: unknown, options: IDipRequestOptions = {}) => request<T>('POST', path, options, body),
        put: <T>(path: string, body: unknown, options: IDipRequestOptions = {}) => request<T>('PUT', path, options, body),
        delete: <T>(path: string, options: IDipRequestOptions = {}) => request<T>('DELETE', path, options),
    };

    return { dip, calls };
}
