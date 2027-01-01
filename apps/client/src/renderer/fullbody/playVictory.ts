import type { CharacterId } from '@smash/shared';
import type { FullBodyPilotAssets } from './FullBodyPilot.js';
import { selectResultFrame } from './presentationTimeline.js';

/** Only request the winner at the last stock. Never wait on a download or
 * replace artwork halfway through playback on a slow connection. */
export function prepareVictory(character: CharacterId, slot: number): HTMLImageElement {
  const image = new Image();
  image.decoding = 'async';
  image.src = (import.meta.env.BASE_URL || '/') + 'menu-art/victories/' + character +
    '-' + selectResultFrame('win', slot, 0).clip + '.webp';
  return image;
}

/** Reuse the resident gameplay clip, including its pivots and scale corrections.
 * Fit the entire sequence once so a raised arm cannot shrink the fighter. */
export function playVictory(canvas: HTMLCanvasElement, assets: FullBodyPilotAssets | undefined,
  character: CharacterId, slot: number, motion: boolean, strip: HTMLImageElement): void {
  const variant = selectResultFrame('win', slot, 0).clip;
  const clip = assets?.characters[character]?.[variant];
  if (!clip?.frames.length) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const highResolution = strip.complete && strip.naturalWidth > 0 &&
    strip.naturalWidth % clip.frames.length === 0;
  canvas.dataset.source = highResolution ? 'strip' : 'atlas';
  const poses = clip.frames.map((drawing, i) => {
    if (highResolution) {
      const width = strip.naturalWidth / clip.frames.length;
      const height = strip.naturalHeight;
      return { source: strip, x:i * width, y:0, width, height, flip:false, left:0, top:0, right:width, bottom:height };
    }
    const scale = drawing.scale ?? clip.scale;
    const { x, y, width, height } = drawing.texture.frame;
    const flip = Boolean(drawing.mirrorSource) !== Boolean(clip.mirrorSource);
    const left = -(flip ? width - drawing.root[0]! : drawing.root[0]!) * scale;
    const top = -drawing.root[1]! * scale;
    return { source: drawing.texture.source.resource as CanvasImageSource,
      x, y, width, height, flip, left, top, right: left + width * scale, bottom: top + height * scale };
  });
  const left = Math.min(...poses.map(p => p.left));
  const top = Math.min(...poses.map(p => p.top));
  const w = Math.max(...poses.map(p => p.right)) - left;
  const h = Math.max(...poses.map(p => p.bottom)) - top;
  const zoom = highResolution ? 1 : 880 / Math.max(w, h);
  canvas.width = Math.ceil(w * zoom);
  canvas.height = Math.ceil(h * zoom);
  const start = performance.now();
  let previous = -1;
  const paint = (now: number) => {
    if (!canvas.isConnected) return;
    const { index } = selectResultFrame('win', slot, motion ? (now - start) * 0.06 : Infinity);
    const current = Math.min(index, poses.length - 1);
    if (previous !== current) {
      const p = poses[current]!;
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(p.flip ? -zoom : zoom, 0, 0, zoom,
        ((p.flip ? p.right : p.left) - left) * zoom, (p.top - top) * zoom);
      ctx.drawImage(p.source, p.x, p.y, p.width, p.height, 0, 0, p.right - p.left, p.bottom - p.top);
      canvas.dataset.clip = variant;
      canvas.dataset.pose = String(current);
      canvas.hidden = false;
      previous = current;
    }
    if (motion && current < poses.length - 1 && index < 5) requestAnimationFrame(paint);
  };
  paint(start);
}
