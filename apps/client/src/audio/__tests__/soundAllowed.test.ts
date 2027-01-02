import { afterEach, describe, expect, it, vi } from 'vitest';
import { soundAllowed } from '../soundAllowed';

const stubPlay = (play: () => Promise<void>) => vi.stubGlobal('Audio', class { play = play; });

describe('soundAllowed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is true when the browser plays', async () => {
    stubPlay(() => Promise.resolve());
    await expect(soundAllowed()).resolves.toBe(true);
  });

  it('is false when the browser refuses', async () => {
    stubPlay(() => Promise.reject(new DOMException('blocked', 'NotAllowedError')));
    await expect(soundAllowed()).resolves.toBe(false);
  });

  it('is false when the browser never answers', async () => {
    vi.useFakeTimers();
    stubPlay(() => new Promise(() => {}));
    const allowed = soundAllowed();
    await vi.advanceTimersByTimeAsync(1000);
    await expect(allowed).resolves.toBe(false);
  });
});
