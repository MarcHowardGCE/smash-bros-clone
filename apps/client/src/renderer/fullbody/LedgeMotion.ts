import type { Sprite } from 'pixi.js';

// The same contact socket can be near the top of a hanging drawing and
// near the middle of its release drawing. Preserve the visible center at
// release, then let the authored air pivot take over in six simulation ticks.
export class LedgeMotion {
  private last?: { clip: string; frame: number; x: number; y: number };
  private offset?: { x: number; y: number; start: number };

  reset(): void {
    this.last = undefined;
    this.offset = undefined;
  }

  apply(sprite: Sprite, facing: number, clip: string, frame: number): void {
    const release = clip === 'ledge_drop' || clip === 'ledge_trump';
    const climb = clip === 'ledge_climb';
    if (!release && !climb && clip !== 'ledge_hang' && clip !== 'ledge_catch') {
      this.reset();
      return;
    }

    const sx = sprite.scale.x * facing, sy = sprite.scale.y;
    const x = sprite.x * facing + (sprite.texture.frame.width / 2 - sprite.pivot.x) * sx;
    const y = sprite.y + (sprite.texture.frame.height / 2 - sprite.pivot.y) * sy;
    const last = this.last;
    if (!last || last.clip !== clip || frame < last.frame) this.offset = undefined;
    if (last && release && (last.clip === 'ledge_hang' || last.clip === 'ledge_catch')) {
      this.offset = { x: last.x - x, y: last.y - y, start: frame };
    }
    // Catch and first pull stay socket-locked. Only bridge large changes
    // between the pull, vault and plant drawings, while physics holds still.
    if (last && climb && last.clip === clip && frame === last.frame + 1 &&
        (frame === 12 || frame === 20 || frame === 28) &&
        Math.hypot(last.x - x, last.y - y) > 18) {
      this.offset = { x: last.x - x, y: last.y - y, start: frame - 1 };
    }

    const offset = this.offset;
    const weight = offset ? Math.max(0, 1 - (frame - offset.start) / 6) : 0;
    const dx = (offset?.x ?? 0) * weight, dy = (offset?.y ?? 0) * weight;
    if (weight && sx && sy) {
      sprite.pivot.x -= dx / sx;
      sprite.pivot.y -= dy / sy;
    } else this.offset = undefined;
    this.last = { clip, frame, x: x + dx, y: y + dy };
  }
}
