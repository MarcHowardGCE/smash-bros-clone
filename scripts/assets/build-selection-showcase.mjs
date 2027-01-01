// Repack the shipped drawings for selection only. Never load a gameplay
// atlas to show the three forward-tilt phases and the confirmation pose.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const sharp = createRequire(new URL('../../apps/client/package.json', import.meta.url))('sharp');
const publicDir = path.resolve('apps/client/public');
const source = path.join(publicDir, 'fighter-art-pack-04-v1');
const {characters} = JSON.parse(await fs.readFile(path.join(source,'manifest.json'), 'utf8'));
const pixels = 4;
const width = 104 * pixels, height = 92 * pixels;
for (const id of ['zane-corvo', 'velvet-reply']) {
  const {forward_tilt: tilt, taunt_side: lock} = characters[id].clips;
  if (tilt.frames.length !== 3 || !lock.frames[2]) throw Error('Review the showcase clips for ' + id);
  const cells = [...tilt.frames, lock.frames[2]];
  const layers = await Promise.all(cells.map(async (frame, i) => {
    const clip = i === 3 ? lock : tilt;
    const [left, top, w, h] = frame.rect;
    const scale = (frame.scale ?? clip.scale) * pixels;
    const drawWidth = Math.round(w * scale), drawHeight = Math.round(h * scale);
    const x = width/2 - Math.round(frame.root[0] * scale);
    const y = height - Math.round(frame.root[1] * scale);
    if (x < 0 || y < 0 || x + drawWidth > width || y + drawHeight > height) {
      throw Error(id + ' frame ' + i + ' exceeds its cell');
    }
    const input = await sharp(path.join(source, frame.image ?? clip.image))
      .extract({left, top, width:w, height:h}).resize(drawWidth, drawHeight, {fit:'fill'}).png().toBuffer();
    return {input, left:i*width+x, top:y};
  }));
  const out = path.join(publicDir, 'menu-art', id + '-select-showcase.webp');
  const info = await sharp({create:{width:width*cells.length, height, channels:4, background:'#00000000'}})
    .composite(layers).webp({quality:92, alphaQuality:100}).toFile(out);
  console.log(id, info.width, info.height, info.size);
}
