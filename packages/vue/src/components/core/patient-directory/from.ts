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

/** A six-character short code (Crockford base32; O, I and L are read as 0, 1, 1). */
export const PATIENT_SHORT_CODE = /^[0-9A-HJKMNP-TV-Z]{6}$/i;

export function isPatientShortCode(value: string): boolean {
    return PATIENT_SHORT_CODE.test(value.trim());
}
