export function getPatientDirectoryFrom(value: unknown, useCase: string, origin = typeof window === 'undefined' ? 'http://portal.local' : window.location.origin): string | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }

    try {
        const url = new URL(value, origin);

        if (url.origin === origin && url.pathname === `/${useCase}/patients`) {
            return url.pathname + url.search + url.hash;
        }
    } catch {
        return undefined;
    }

    return undefined;
}
