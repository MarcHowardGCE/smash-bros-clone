import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../AudioManager';

describe('arena music handoff', () => {
  const opened: Track[] = [];
  class Track {
    currentTime = 0;
    volume = 1;
    paused = true;
    constructor(public src: string) { opened.push(this); }
    play = vi.fn(async () => { this.paused = false; });
    pause = vi.fn(() => { this.paused = true; });
  }
  // Let play() and its rejection handlers settle before stepping the animation clock.
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  let now = 0;
  let nextId = 0;
  const frames = new Map<number,FrameRequestCallback>();
  function step(ms: number) {
    now += ms;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(fn => fn(now));
  }
  let audio: AudioManager;

  beforeEach(() => {
    opened.length = 0;
    now = 0;
    vi.stubGlobal('Audio', Track);
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      frames.set(++nextId,fn);
      return nextId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    audio = new AudioManager({volume:.8});
    audio.playTrack('main-menu');
  });

  afterEach(() => {
    audio.stopCurrentTrack();
    frames.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('respects volume and mute on both tracks and stops the old one', async () => {
    audio.playTrack('stage10',600);
    await settle();
    const levels = () => opened.map(track => track.volume);
    expect(levels()).toEqual([.8,0]);
    step(300);
    expect(levels()).toEqual([.4,.4]);
    audio.setMuted(true);
    audio.setVolume(.6);
    expect(levels()).toEqual([0,0]);
    audio.setMuted(false);
    expect(levels()).toEqual([.3,.3]);
    audio.playTrack('stage10',600);
    step(300);
    expect(levels()).toEqual([0,.6]);
    expect(opened[0]!.paused).toBe(true);
    expect(opened[1]!.paused).toBe(false);
    expect(frames.size).toBe(0);
  });

  it('stops both tracks if the player leaves before the new play promise settles', async () => {
    audio.playTrack('stage1',600);
    audio.playTrack('main-menu');
    await settle();
    step(900);
    expect(opened.map(track => track.paused)).toEqual([true,true,false]);
    expect(opened[2]!.volume).toBe(.8);
    expect(frames.size).toBe(0);
  });

  it('fades out the menu during blocked playback and starts the arena quietly on retry', async () => {
    vi.stubGlobal('Audio', class extends Track {
      constructor(src: string) {
        super(src);
        this.play.mockRejectedValueOnce(new Error('autoplay blocked'));
      }
    });
    audio.playTrack('stage1',600);
    await settle();
    step(600);
    expect(opened[0]!.paused).toBe(true);
    const arena = opened[1]!;
    expect(arena.volume).toBe(0);
    window.dispatchEvent(new KeyboardEvent('keydown'));
    await settle();
    expect(arena.play).toHaveBeenCalledTimes(2);
    step(300);
    expect(arena.volume).toBe(.4);
    step(300);
    expect(arena.volume).toBe(.8);
  });
});
