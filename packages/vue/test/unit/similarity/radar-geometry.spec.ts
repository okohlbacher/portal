import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { stepFromPoint, vertexOf } from '../../../src/components/core/similarity/radar-geometry';

afterEach(async () => {
    await flushPromises();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});
enableAutoUnmount(afterEach);

describe('RadarGeometry', () => {
    it('should project and clamp points for arbitrary axis counts', () => {
        for (const count of [3, 4, 5, 6, 7]) {
            for (let axis = 0; axis < count; axis++) {
                for (let step = 0; step <= 4; step++) {
                    const point = vertexOf(step, 4, axis, count, 80);

                    expect(Math.hypot(point.x, point.y)).toBeCloseTo(20 * step);
                    expect(stepFromPoint(point.x, point.y, 4, axis, count, 80)).toBe(step);
                }
            }
        }

        expect(stepFromPoint(0, -31, 4, 0, 3, 80)).toBe(2);
        expect(stepFromPoint(0, -1000, 4, 0, 3, 80)).toBe(4);
        expect(stepFromPoint(0, 1000, 4, 0, 3, 80)).toBe(0);
    });
});
