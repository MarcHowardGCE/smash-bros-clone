import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderStageSelectScreen } from '../StageSelectScreen';
import { STAGES, type StageConfig } from '../../stages/stageConfig';

describe('StageSelectScreen', () => {
  let container: HTMLElement;

  const stages: StageConfig[] = [
    {
      id: 'stage-1',
      displayName: 'Stage 1',
      backgroundImage: 'stage1.png',
      musicTrack: 'stage1.mp3',
    },
    {
      id: 'stage-2',
      displayName: 'Stage 2',
      backgroundImage: 'stage2.png',
      musicTrack: 'stage2.mp3',
    },
  ];

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('returns through the panorama to the column that entered it', () => {
    const screen = renderStageSelectScreen(container, STAGES, vi.fn());
    const highlighted = () => container.querySelector<HTMLElement>('[data-previewed]')?.dataset.stageIdx;
    const move = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', {key}));
    try {
      for (const start of [6, 7, 8]) {
        container.querySelector<HTMLElement>('[data-stage-idx="' + start + '"]')!.focus();
        move('ArrowDown');
        expect(highlighted()).toBe('9');
        move('ArrowDown');
        expect(highlighted()).toBe('10');
        move('ArrowUp');
        expect(highlighted()).toBe('9');
        move('ArrowUp');
        expect(highlighted()).toBe(String(start));
      }
    } finally {
      screen.destroy();
    }
  });

  it('ignores repeated Enter and still allows a genuine Enter confirmation', () => {
    const onSelected = vi.fn();
    renderStageSelectScreen(container, stages, onSelected);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
    expect(onSelected).not.toHaveBeenCalled();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(onSelected).toHaveBeenCalledTimes(1);
    expect(onSelected).toHaveBeenCalledWith(stages[0]);
  });
});
