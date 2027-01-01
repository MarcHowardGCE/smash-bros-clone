import type {TextureSource} from 'pixi.js';
import type {CharacterId} from '@smash/shared';
import type {FullBodyPilotAssets} from './FullBodyPilot.js';

const pending=new WeakMap<object,Map<TextureSource,Promise<void>>>();
/** Upload the selected lineup before Ready. Keep only in-flight work cached:
 * a later preparation must be able to restore textures evicted by GPU GC. */
export async function prepareFighterTextures(renderer:unknown,assets:FullBodyPilotAssets|undefined,ids:readonly CharacterId[]):Promise<number>{
 const prepare=(renderer as {prepare?:{upload(sources:TextureSource[]):Promise<void>}}|undefined)?.prepare;
 if(!prepare||!renderer||typeof renderer!=='object'||!assets)return 0;
 const sources=new Set<TextureSource>();
 for(const id of new Set(ids))for(const clip of Object.values(assets.characters[id]??{}))for(const frame of clip?.frames??[])if(frame.texture?.source)sources.add(frame.texture.source);
 for(const effect of Object.values(assets.effects??{}))for(const frame of effect.frames)if(frame.texture?.source)sources.add(frame.texture.source);
 if(!sources.size)return 0;
 let cache=pending.get(renderer);if(!cache){cache=new Map();pending.set(renderer,cache);}
 const fresh:TextureSource[]=[],jobs=new Set<Promise<void>>();
 for(const source of sources){const job=cache.get(source);if(job)jobs.add(job);else fresh.push(source);}
 if(fresh.length){const current=cache;let batch:Promise<void>;
  batch=Promise.resolve().then(()=>prepare.upload(fresh)).finally(()=>{for(const source of fresh)if(current.get(source)===batch)current.delete(source);});
  for(const source of fresh)cache.set(source,batch);jobs.add(batch);
 }
 await Promise.all(jobs);return sources.size;
}
