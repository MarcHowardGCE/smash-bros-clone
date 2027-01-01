import type {PlayerState} from '@smash/shared';
import {PredictionPresentation} from './PredictionPresentation.js';
/** Bounded render-only correction offsets. Never interpolate gameplay contacts. */
export class RemotePresentation {
 private readonly offsets=new Map<string,PredictionPresentation>();
 private previous:{tick:number;players:Record<string,PlayerState>}|undefined;
 clear():void{this.offsets.clear();this.previous=undefined;}
 project(players:Record<string,PlayerState>,tick:number,localId:string|null,sample:(tick:number)=>Record<string,PlayerState>|undefined,now:number,excluded:ReadonlySet<string>=new Set()):void{
  const revised=this.previous?sample(this.previous.tick):undefined;
  for(const [id,player]of Object.entries(players)){
   if(id===localId)continue;
   if(excluded.has(id)){this.offsets.delete(id);continue;}
   let offset=this.offsets.get(id);if(!offset){offset=new PredictionPresentation();this.offsets.set(id,offset);}
   if(this.previous)offset.reconcile(this.previous.players[id]??null,revised?.[id]??null,now);
  }
  // Store model positions before projection, not previously offset pixels.
  this.previous={tick,players:structuredClone(Object.fromEntries(Object.entries(players).filter(([id])=>!excluded.has(id))))};
  for(const [id,player]of Object.entries(players))if(id!==localId&&!excluded.has(id))players[id]=this.offsets.get(id)!.present(player,now);
 }
}
