// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../../../../src/runtime/server/agent/rate-limit';

describe('RateLimiter', () => {
    it('allows requests up to the limit', () => {
        const limiter = new RateLimiter();

        for (let i = 0; i < 5; i++) {
            expect(limiter.check('user-1', 5)).toBe(true);
        }
    });

    it('rejects requests beyond the limit', () => {
        const limiter = new RateLimiter();

        for (let i = 0; i < 5; i++) {
            limiter.check('user-1', 5);
        }

        expect(limiter.check('user-1', 5)).toBe(false);
    });

    it('tracks users independently', () => {
        const limiter = new RateLimiter();

        for (let i = 0; i < 5; i++) {
            limiter.check('user-1', 5);
        }

        expect(limiter.check('user-1', 5)).toBe(false);
        expect(limiter.check('user-2', 5)).toBe(true);
    });

    it('allows requests again after the sliding window', () => {
        const limiter = new RateLimiter();

        limiter.check('user-1', 1);

        // Backdate the hit to just outside the 60 s window.
        const { hits } = (limiter as unknown as { hits: Map<string, number[]> });
        const userHits = hits.get('user-1');

        if (userHits) {
            userHits[0] = Date.now() - 61_000;
        }

        expect(limiter.check('user-1', 1)).toBe(true);
    });
});
