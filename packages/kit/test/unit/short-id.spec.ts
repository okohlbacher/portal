import { describe, expect, it } from 'vitest';
import { shortId } from '../../src';

describe('shortId', () => {
    it.each([
        ['', '0HS7E7'],
        ['a', 'J0RA9F'],
        ['4d593b1e-c778-4f06-b6ef-94617c3111a1', '55SCMN'],
        ['4D593B1E-C778-4F06-B6EF-94617C3111A1', '55SCMN'],
        ['cde81efe-b853-5e23-beff-015b38ff99aa', '9HB60T'],
        ['Ärztin', 'NAS3G1'],
    ])('matches the gateway test vector for %j', (pseudonym, code) => {
        expect(shortId(pseudonym)).toBe(code);
    });
});
