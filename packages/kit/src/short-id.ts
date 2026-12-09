const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function shortId(pseudonym: string): string {
    let hash = 0x811c9dc5;

    for (const byte of new TextEncoder().encode(pseudonym.toLowerCase())) {
        hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
    }

    const bits = ((hash ^ (hash >>> 30)) & 0x3fffffff) >>> 0;
    let code = '';

    for (let shift = 25; shift >= 0; shift -= 5) {
        code += ALPHABET[(bits >>> shift) & 31];
    }

    return code;
}
