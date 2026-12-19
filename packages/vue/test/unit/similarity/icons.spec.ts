import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { marker, toneIcon } from '../../../src/components/core/similarity/utils';

const require = createRequire(import.meta.url);
const icons = JSON.parse(readFileSync(require.resolve('@iconify-json/fa6-solid/icons.json'), 'utf8'));
const directory = path.resolve(import.meta.dirname, '../../../src/components/core/similarity');

describe('similarity markers', () => {
    it.each([['EXACT', '= '], ['PARTIAL', '≈ ']])('should render %s as the text marker %s', (tone, text) => {
        expect(marker(tone)).toBe(text);
        expect(toneIcon(tone)).toBeUndefined();
    });

    it('should use only icons available in the installed collection', () => {
        const names = readdirSync(directory).filter((name) => /\.(vue|ts)$/.test(name)).flatMap((name) =>
            readFileSync(path.join(directory, name), 'utf8').matchAll(/fa6-solid:([a-z0-9-]+)/g).toArray().map((match) => match[1]));

        expect(names.length).toBeGreaterThan(0);

        for (const name of names) {
            expect(icons.icons[name] ?? icons.aliases?.[name], name).toBeDefined();
        }
    });
});
