import { vi } from 'vitest';
import type { AssistantEvent } from '../../src/runtime/shared/types';

export function eventFrame(event: AssistantEvent) {
    return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export function streamResponse(frames: string[], status = 200) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            for (const frame of frames) {
                controller.enqueue(encoder.encode(frame));
            }

            controller.close();
        },
    });

    return new Response(stream, {
        status,
        headers: { 'content-type': 'text/event-stream' },
    });
}

export function eventsResponse(events: AssistantEvent[]) {
    return streamResponse(events.map(eventFrame));
}

/** A `fetch` stub whose response stream the test feeds event by event; aborting the request errors the stream like a browser does. */
export function controlledFetch() {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
        start(value) {
            controller = value;
        },
    });
    const fetch = vi.fn((_input: string, init: RequestInit) => {
        init.signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));

        return Promise.resolve(new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
        }));
    });

    return {
        fetch,
        push: (...events: AssistantEvent[]) => events.forEach((event) => controller.enqueue(encoder.encode(eventFrame(event)))),
        close: () => controller.close(),
    };
}
