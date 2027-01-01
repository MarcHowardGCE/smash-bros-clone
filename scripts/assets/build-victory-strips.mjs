// Repack the same victory drawings used by gameplay, with no 164px atlas cap.
// Every pose in a strip shares a stage-space origin and pixels per game unit.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const sharp = createRequire(new URL('../../apps/client/package.json', import.meta.url))('sharp');
const root = path.resolve('apps/client/public');
const output = path.join(root, 'menu-art', 'victories');
await fs.mkdir(output, {recursive:true});
let total = 0;
for (const pack of ['pilot', 'newcomers', 'pack-03', 'pack-04']) {
  const dir = path.join(root, 'fighter-art-' + pack + '-v1');
  const {characters} = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
  for (const [id, {clips}] of Object.entries(characters)) {
    for (const variant of ['victory_1', 'victory_2', 'victory_3']) {
      const clip = clips[variant];
      if (!clip?.frames.length) throw Error('Missing ' + id + '/' + variant);
      const poses = clip.frames.map(f => {
        const [left, top, width, height] = f.rect;
        const scale = f.scale ?? clip.scale;
        const flip = Boolean(f.mirrorSource) !== Boolean(clip.mirrorSource);
        const x = (flip ? width - f.root[0] : f.root[0]) * scale;
        const y = f.root[1] * scale;
        return { left, top, width, height, x, y, flip, scale, file: f.image ?? clip.image };
      });
      const ox = Math.max(...poses.map(p => p.x));
      const oy = Math.max(...poses.map(p => p.y));
      const w = ox + Math.max(...poses.map(p => p.width * p.scale - p.x));
      const h = oy + Math.max(...poses.map(p => p.height * p.scale - p.y));
      const zoom = Math.min(440 / h, ...poses.map(p => 1 / p.scale));
      const width = Math.ceil(w * zoom) + 2;
      const height = Math.ceil(h * zoom) + 2;
      const cells = [];
      for (const p of poses) {
        const {left, top, width:sw, height:sh} = p;
        const dw = Math.round(sw * p.scale * zoom);
        const dh = Math.round(sh * p.scale * zoom);
        const raw = await sharp(path.join(dir,p.file)).extract({left,top,width:sw,height:sh})
          .resize(dw, dh, {fit:'fill'}).png().toBuffer();
        const input = p.flip ? await sharp(raw).flop().png().toBuffer() : raw;
        const x = 1 + Math.round((ox - p.x) * zoom);
        const y = 1 + Math.round((oy - p.y) * zoom);
        if (x < 0 || y < 0 || x + dw > width || y + dh > height) throw Error('Clipped ' + id + '/' + variant);
        cells.push({input, left:width*cells.length + x, top:y});
      }
      const info = await sharp({create:{width:width*cells.length,height,channels:4,background:'#00000000'}})
        .composite(cells).webp({quality:94,alphaQuality:100}).toFile(path.join(output,id+'-'+variant+'.webp'));
      total += info.size;
      console.log(id, variant, width, height, info.size);
    }
  }
}
console.log('Total bytes', total);
