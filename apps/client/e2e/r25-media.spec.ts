import { expect, test } from '@playwright/test';

test('the score screen ships complete, transparent victory strips and a decodable end sting', async ({page}) => {
  await page.goto('/');
  const evidence = await page.evaluate(async () => {
    const audio = new OfflineAudioContext(1,44100,44100);
    const cue = await audio.decodeAudioData(await (await fetch('/audio/sfx/finish.wav')).arrayBuffer());
    const peak = cue.getChannelData(0).reduce((a,v) => Math.max(a,Math.abs(v)),0);
    const cells: {id:string; variant:string; opaque:number; transparent:number}[] = [];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d',{willReadFrequently:true})!;
    for (const pack of ['pilot-v1/production','newcomers-v1/dojo','pack-03-v1/production','pack-04-v1/production']) {
      const manifest = await (await fetch('/fighter-art-' + pack + '/manifest.json')).json();
      for (const id of Object.keys(manifest.characters)) {
        for (const variant of ['victory_1','victory_2','victory_3']) {
          const count = manifest.characters[id].clips[variant].frames.length;
          const image = new Image();
          image.src = '/menu-art/victories/' + id + '-' + variant + '.webp';
          await image.decode();
          if (image.width % count) throw Error(id + '/' + variant + ' has a partial cell');
          canvas.width = image.width/count;
          canvas.height = image.height;
          for (let i = 0; i < count; i++) {
            ctx.clearRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(image,-i*canvas.width,0);
            const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data;
            let opaque = 0, transparent = 0;
            for (let j = 3; j < pixels.length; j+=4) {
              if (pixels[j]! > 210) opaque++;
              if (pixels[j]! < 5) transparent++;
            }
            const area = canvas.width*canvas.height;
            cells.push({id,variant,opaque:opaque/area,transparent:transparent/area});
          }
        }
      }
    }
    return { cells, peak, duration:cue.duration };
  });
  expect(new Set(evidence.cells.map(c => c.id + c.variant)).size).toBe(30);
  expect(evidence.cells.filter(c => c.opaque < .04 || c.transparent < .05)).toEqual([]);
  expect(evidence.peak).toBeGreaterThan(.04);
  expect(evidence.peak).toBeLessThan(1);
  expect(evidence.duration).toBeCloseTo(.88);
  console.log('Victory pose cells',evidence.cells.length,'finish peak',evidence.peak,'seconds',evidence.duration);
});
