const WINDOW_MS = 60_000;

/**
 * Sliding-window rate limiter: `limit` turns per user per 60 seconds.
 */
export class RateLimiter {
    private readonly hits = new Map<string, number[]>();

    /**
     * Records a hit for `userId` and returns true when the user is still within
     * `limit` requests in the last 60 s. Returns false without recording when
     * the limit is exceeded.
     */
    check(userId: string, limit: number): boolean {
        const now = Date.now();
        const windowStart = now - WINDOW_MS;
        const userHits = (this.hits.get(userId) ?? []).filter((t) => t > windowStart);

        if (userHits.length >= limit) {
            this.hits.set(userId, userHits);

            return false;
        }

        userHits.push(now);
        this.hits.set(userId, userHits);

        return true;
    }
}

let shared: RateLimiter | undefined;

export function getRateLimiter(): RateLimiter {
    shared ??= new RateLimiter();

    return shared;
}
