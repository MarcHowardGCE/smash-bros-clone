import {it,expect,vi} from 'vitest';
import {prepareFighterTextures} from './prepareFighterTextures.js';
const assets=(a:object,b:object)=>({characters:{'mr-wrong':{idle:{frames:[{texture:{source:a}}]},jab1:{frames:[{texture:{source:a}}]}},loopy:{idle:{frames:[{texture:{source:b}}]}}}} as any);
it('deduplicates atlas sources, includes effects and excludes unselected fighters',async()=>{
 const a={},b={},effect={},art=assets(a,b);art.effects={spark:{frames:[{texture:{source:effect}}]}};const renderer={prepare:{upload:vi.fn(async(_sources:unknown[])=>{})}};
 expect(await prepareFighterTextures(renderer,art,['mr-wrong','mr-wrong'])).toBe(2);expect(renderer.prepare.upload.mock.calls[0]![0]).toEqual([a,effect]);
});
it('shares concurrent preparation and does not signal readiness before upload finishes',async()=>{
 let release!:()=>void;const gate=new Promise<void>(r=>release=r),upload=vi.fn(()=>gate),renderer={prepare:{upload}},art=assets({},{});let ready=false;
 const first=prepareFighterTextures(renderer,art,['mr-wrong']).then(()=>ready=true),second=prepareFighterTextures(renderer,art,['mr-wrong']);await Promise.resolve();expect(upload).toHaveBeenCalledOnce();expect(ready).toBe(false);release();await Promise.all([first,second]);expect(ready).toBe(true);
 await prepareFighterTextures(renderer,art,['mr-wrong']);expect(upload).toHaveBeenCalledTimes(2);
});
it('retries a failed upload and tolerates renderers without a prepare system',async()=>{
 const upload=vi.fn().mockRejectedValueOnce(new Error('GPU upload failed')).mockResolvedValue(undefined),renderer={prepare:{upload}},art=assets({},{});
 await expect(prepareFighterTextures(renderer,art,['mr-wrong'])).rejects.toThrow('GPU upload failed');await expect(prepareFighterTextures(renderer,art,['mr-wrong'])).resolves.toBe(1);expect(upload).toHaveBeenCalledTimes(2);
 expect(await prepareFighterTextures({},art,['mr-wrong'])).toBe(0);
});
