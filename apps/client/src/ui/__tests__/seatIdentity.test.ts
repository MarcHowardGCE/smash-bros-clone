import { describe, expect, it } from 'vitest';
import { markerOffsets, seatEmblem } from '../../SeatIdentity';
import type { RenderPlayerState } from '../../network/InterpolationBuffer';
import { CombatHUD } from '../CombatHUD';

describe('seat identity', () => {
  it('uses a distinct outline and digit per slot independent of colour', () => {
    const seats = [0,1,2,3].map(seatEmblem);
    expect(new Set(seats.map(s => s.outline.join())).size).toBe(4);
    expect(new Set(seats.map(s => s.digit.join())).size).toBe(4);
  });

  it('packs ties symmetrically and ignores eliminated, distant and knocked-out fighters', () => {
    const tied = [3,0,1,2].map(slotIndex => ({slotIndex, x:120, y:240}));
    expect(markerOffsets(tied)).toEqual([-45,-15,15,45]);
    expect(markerOffsets([
      {slotIndex:0,x:0,y:0}, {slotIndex:1,x:0,y:0,isKnockedOut:true},
      {slotIndex:2,x:0,y:0,stocks:0}, {slotIndex:3,x:0,y:40},
    ])).toEqual([0,0,0,0]);
    expect(markerOffsets([{slotIndex:0,x:0,y:0},{slotIndex:1,x:0,y:40,characterId:'abe-lincoln'}]))
      .toEqual([-15,15,0,0]);
  });

  it('retains portrait nodes, changes stocks and removes stale seats on a smaller rematch', () => {
    const hud = new CombatHUD();
    const panel = document.createElement('div');
    const players = [0,1,2,3].map(slotIndex => ({
      slotIndex, characterId:'zane-corvo', stocks:3, id:String(slotIndex), percent:0,
    })) as RenderPlayerState[];
    const color = () => '#ffffff';
    hud.update(panel, players, '0', color);
    const p1 = panel.querySelector('[data-mine]')!;
    const img = p1.querySelector('img')!;
    expect(img.src).toContain('zane-corvo-select-tile-v2.webp');
    const observer = new MutationObserver(() => {});
    observer.observe(panel, {childList:true, attributes:true, subtree:true, characterData:true});
    hud.update(panel, players, '0', color);
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();
    hud.update(panel, [{...players[0]!,stocks:2,percent:127.8},players[1]!], '1', color);
    expect(panel.children).toHaveLength(2);
    expect(p1.querySelector('img')).toBe(img);
    expect(p1.querySelector('strong')!.textContent).toBe('127%');
    expect(p1.querySelectorAll('.spent')).toHaveLength(1);
    expect(panel.querySelector('[data-mine]')!.getAttribute('data-seat')).toBe('1');
  });
});
