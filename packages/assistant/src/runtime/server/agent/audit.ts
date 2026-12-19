import { constants } from 'node:fs';
import { access, appendFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { IAuditEntry } from './types';

/**
 * Appends one JSON line to the audit file, or writes to stdout when no file
 * is configured. Rejects when the line cannot be written. The token and the
 * API key must never appear in an entry.
 */
export async function writeAuditEntryStrict(auditFile: string, entry: IAuditEntry): Promise<void> {
    const line = `${JSON.stringify(entry)}\n`;

    if (auditFile) {
        await appendFile(auditFile, line, 'utf8');

        return;
    }

    await new Promise<void>((resolve, reject) => {
        process.stdout.write(line, (e) => (e ? reject(e) : resolve()));
    });
}

/** Best effort: like writeAuditEntryStrict, but a failed write is only logged. */
export async function writeAuditEntry(auditFile: string, entry: IAuditEntry): Promise<void> {
    await writeAuditEntryStrict(auditFile, entry).catch((e) => {
        console.error('[assistant] failed to write audit entry:', e);
    });
}

/** True when lines can be appended to the audit file: it is a writable file, or does not exist in a writable directory. */
export async function isAuditWritable(auditFile: string): Promise<boolean> {
    if (!auditFile) {
        return true;
    }

    try {
        if (!(await stat(auditFile)).isFile()) {
            return false;
        }

        await access(auditFile, constants.W_OK);

        return true;
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
            return false;
        }
    }

    try {
        const directory = dirname(auditFile);

        if (!(await stat(directory)).isDirectory()) {
            return false;
        }

        await access(directory, constants.W_OK | constants.X_OK);

        return true;
    } catch {
        return false;
    }
}
