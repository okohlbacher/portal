import { appendFile } from 'node:fs/promises';
import type { IAuditEntry } from './types';

/**
 * Appends one JSON line to the audit file, or writes to stdout when no file
 * is configured. The token and the API key must never appear in an entry.
 */
export async function writeAuditEntry(auditFile: string, entry: IAuditEntry): Promise<void> {
    const line = `${JSON.stringify(entry)}\n`;

    if (auditFile) {
        await appendFile(auditFile, line, 'utf8').catch((e) => {
            console.error('[assistant] failed to write audit file:', e);
        });
    } else {
        process.stdout.write(line);
    }
}
