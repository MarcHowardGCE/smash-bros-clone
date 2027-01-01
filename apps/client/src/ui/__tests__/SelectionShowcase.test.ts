import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerId } from '@smash/shared';
import { showcase } from '../SelectionShowcase';
import { UIManager } from '../UIManager';

const fighters = [
  { id: 'zane-corvo', displayName: 'Zane Corvo' },
  { id: 'velvet-reply', displayName: 'The Velvet Reply' },
];

describe('selection showcase', () => {
  let overlay: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers();
    overlay = document.createElement('div');
    overlay.id = 'overlay';
    document.body.append(overlay);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    overlay.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('ignores a late decode and cancels a pending strike when the seat changes', async () => {
    const decodes: (() => void)[] = [];
    vi.stubGlobal('Image', class {
      decode() { return new Promise<void>(resolve => decodes.push(resolve)); }
    });
    const picture = document.createElement('picture');
    overlay.append(picture);
    showcase(picture, 'zane-corvo', true);
    showcase(picture, 'velvet-reply', false);
    decodes[1]!();
    await vi.advanceTimersByTimeAsync(420);
    expect(picture.dataset.pose).toBe('windup');
    decodes[0]!();
    await vi.advanceTimersByTimeAsync(9 * 48);
    expect(picture.dataset.pose).toBe('strike');
    expect(picture.style.getPropertyValue('--showcase')).toContain('velvet-reply');
    showcase(picture, 'all-rounder', false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(picture.dataset.pose).toBeUndefined();
    expect(picture.hasAttribute('data-confirmed')).toBe(false);
    expect(picture.style.getPropertyValue('--showcase')).toBe('');
  });

  it('cannot advance an old lineup after another screen replaces the lock pose', () => {
    const ui = new UIManager(overlay);
    const selected = vi.fn();
    ui.showCharacterSelect(fighters, 2, selected, [], undefined, undefined, fighters);
    overlay.querySelectorAll<HTMLButtonElement>('[data-ready-slot]').forEach(btn => btn.click());
    expect(overlay.querySelector<HTMLElement>('.fighter-picker')!.inert).toBe(true);
    ui.showConnecting();
    vi.advanceTimersByTime(500);
    expect(selected).not.toHaveBeenCalled();
  });

  it('only sounds once for a requested and acknowledged lock, never a rejection or restore', () => {
    const ui = new UIManager(overlay);
    const mine = 'p1' as PlayerId;
    const peer = 'p2' as PlayerId;
    const lock = vi.fn();
    ui.onFighterLock = lock;
    ui.setPlayerId(mine);
    ui.showNetworkCharacterSelect(fighters, mine, [mine, peer], vi.fn(), vi.fn());
    const button = overlay.querySelector<HTMLButtonElement>('#network-charselect-confirm-btn')!;
    ui.updateNetworkCharacterSelect(mine, 'zane-corvo', true);
    ui.updateNetworkCharacterSelect(mine, 'zane-corvo', false);
    button.click();
    ui.showNetworkCharacterSelectConfirmError('Try again');
    button.click();
    ui.updateNetworkCharacterSelect(peer, 'velvet-reply', true);
    expect(lock).not.toHaveBeenCalled();
    ui.updateNetworkCharacterSelect(mine, 'zane-corvo', true);
    ui.updateNetworkCharacterSelect(mine, 'zane-corvo', true);
    expect(lock).toHaveBeenCalledTimes(1);
    ui.showConnecting();
  });
});
