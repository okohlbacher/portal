import type { AssistantEvent } from './types';

/**
 * Incremental parser for the chat event stream (`fetch` + `body.getReader()`, since `EventSource` cannot POST).
 * Feed it decoded text chunks in arrival order; it calls `onEvent` once per complete frame.
 * Frames whose `data` is not valid JSON are skipped.
 */
export function createEventParser(onEvent: (event: AssistantEvent) => void) {
    let buffer = '';

    return (chunk: string) => {
        buffer += chunk.replace(/\r\n?/g, '\n');

        let end = buffer.indexOf('\n\n');

        while (end !== -1) {
            const frame = buffer.slice(0, end);

            buffer = buffer.slice(end + 2);

            const data = frame
                .split('\n')
                .filter((line) => line.startsWith('data:'))
                .map((line) => line.slice(5).replace(/^ /, ''))
                .join('\n');

            if (data) {
                try {
                    onEvent(JSON.parse(data) as AssistantEvent);
                } catch {
                    // ponytail: malformed frame dropped; the stream still ends with `done` or the connection closes
                }
            }

            end = buffer.indexOf('\n\n');
        }
    };
}
