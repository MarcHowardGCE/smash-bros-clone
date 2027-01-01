import type {TextureSource} from 'pixi.js';
import type {CharacterId} from '@smash/shared';
import type {FullBodyPilotAssets} from './FullBodyPilot.js';

const leases=new WeakMap<TextureSource,{owners:number;original:boolean}>();
/** Hold only an active renderer's atlas/effect pages. Restore GC after its last owner leaves. */
export function retainFighterTextures(assets:FullBodyPilotAssets,ids:readonly CharacterId[]):()=>void{
 const sources=new Set<TextureSource>();
 for(const id of new Set(ids))for(const clip of Object.values(assets.characters[id]??{}))for(const frame of clip?.frames??[])if(frame.texture?.source)sources.add(frame.texture.source);
 for(const effect of Object.values(assets.effects??{}))for(const frame of effect.frames)if(frame.texture?.source)sources.add(frame.texture.source);
 for(const source of sources){let lease=leases.get(source);if(!lease){lease={owners:0,original:source.autoGarbageCollect};leases.set(source,lease);source.autoGarbageCollect=false;}lease.owners++;}
 let released=false;return ()=>{if(released)return;released=true;for(const source of sources){const lease=leases.get(source);if(lease&&--lease.owners===0){source.autoGarbageCollect=lease.original;leases.delete(source);}}};
}
