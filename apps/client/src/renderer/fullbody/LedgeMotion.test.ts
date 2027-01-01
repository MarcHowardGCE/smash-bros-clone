import { describe, expect, it } from 'vitest';
import { Sprite, Texture } from 'pixi.js';
import { LedgeMotion } from './LedgeMotion.js';

describe('ledge drawing registration', () => {
  for (const facing of [1, -1] as const) {
    it.each(['ledge_drop', 'ledge_trump'])('retains the hanging center for %s facing ' + facing, clip => {
      const motion = new LedgeMotion();
      const sprite = new Sprite(Texture.EMPTY);
      sprite.scale.set(.5);
      const show = (name: string, tick: number, x: number, y: number) => {
        sprite.pivot.set(sprite.texture.frame.width / 2 - 2*x, sprite.texture.frame.height / 2 - 2*y);
        motion.apply(sprite, facing, name, tick);
        return [(sprite.texture.frame.width/2 - sprite.pivot.x)*.5*facing,
          (sprite.texture.frame.height/2 - sprite.pivot.y)*.5];
      };
      const hang = show('ledge_hang', 40, -24, 36);
      expect(show(clip, 0, 0, 0)).toEqual(hang);
      expect(show(clip, 0, 0, 0)).toEqual(hang);
      expect(show(clip, 3, 0, 0)).toEqual([-12*facing, 18]);
      expect(show(clip, 6, 0, 0)).toEqual([0*facing, 0]);
      show('ledge_hang', 40, -24, 36);
      show(clip, 0, 0, 0);
      expect(show('hit_launch', 0, 4, 5)).toEqual([4*facing,5]);
      expect(show(clip, 1, 1, 2)).toEqual([facing,2]);
      sprite.destroy();
    });
  }

  it('bridges the vault on simulation ticks and settles on the authored landing', () => {
    const motion = new LedgeMotion();
    const sprite = new Sprite(Texture.EMPTY);
    const draw = (tick: number, y: number) => {
      sprite.pivot.set(0, -y);
      motion.apply(sprite, 1, 'ledge_climb', tick);
      return -sprite.pivot.y;
    };
    expect(draw(11, 30)).toBe(30);
    expect(draw(12, -42)).toBeCloseTo(18);
    expect(draw(12, -42)).toBeCloseTo(18);
    expect(draw(14, -42)).toBeCloseTo(-6);
    expect(draw(17, -42)).toBe(-42);
    expect(draw(34, -50)).toBe(-50);
    sprite.destroy();
  });
});
