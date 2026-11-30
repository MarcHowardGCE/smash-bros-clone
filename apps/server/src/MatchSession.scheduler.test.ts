import { afterEach, it, expect, vi } from 'vitest';
import { performance } from 'node:perf_hooks';
import { MatchSession } from './MatchSession';
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
it('sleeps between 60 Hz ticks instead of spinning, and preserves paused/resumed cadence', () => {
    vi.useFakeTimers();
    const epoch = Date.now();
    vi.spyOn(performance, 'now').mockImplementation(() => Date.now() - epoch);
    vi.spyOn(globalThis, 'clearImmediate').mockImplementation(handle => clearTimeout(handle as any));
    const immediate = vi.spyOn(globalThis, 'setImmediate').mockImplementation((fn: any, ...args: any[]) => setTimeout(fn, 1, ...args) as any), timer = vi.spyOn(globalThis, 'setTimeout');
    let broadcasts = 0;
    const session = new MatchSession({ playerIds: ['a', 'b'], characterIds: { a: 'all-rounder', b: 'all-rounder' }, onBroadcast: () => broadcasts++, onMatchOver: () => { } });
    const internal = session as any;
    try {
        session.start();
        expect(immediate).not.toHaveBeenCalled();
        expect(timer).toHaveBeenCalled();
        expect(Number(timer.mock.calls[0]![1])).toBeGreaterThan(0);
        vi.advanceTimersByTime(1000);
        expect(internal.tickCount).toBeGreaterThanOrEqual(59);
        expect(internal.tickCount).toBeLessThanOrEqual(60);
        expect(broadcasts).toBeGreaterThanOrEqual(19);
        expect(broadcasts).toBeLessThanOrEqual(20);
        expect(timer.mock.calls.length - immediate.mock.calls.length).toBeLessThan(130);
        session.pause();
        const tick = internal.tickCount, count = broadcasts;
        vi.advanceTimersByTime(1000);
        expect(internal.tickCount).toBe(tick);
        expect(broadcasts).toBe(count);
        session.resume();
        vi.advanceTimersByTime(100);
        expect(internal.tickCount - tick).toBeGreaterThanOrEqual(5);
        expect(internal.tickCount - tick).toBeLessThanOrEqual(6);
        session.stop();
        const stopped = internal.tickCount;
        vi.advanceTimersByTime(100);
        expect(internal.tickCount).toBe(stopped);
    }
    finally {
        session.stop();
    }
});
