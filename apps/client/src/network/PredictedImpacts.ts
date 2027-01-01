import type {HitEventData} from '@smash/shared';
export interface ImpactCue {id:string;x:number;y:number;age:number;contact?:HitEventData['contact']}
const LIFE=10;
export const impactId=(epoch:string,tick:number,ordinal:number,h:HitEventData)=>JSON.stringify([epoch,tick,ordinal,h.attackerId,h.defenderId,h.moveId]);
/** Reversible sparks only: no audio, hit flash, shake or gameplay mutation. */
export class PredictedImpacts {
 private readonly shown=new Map<string,number>();
 private readonly confirmed=new Map<number,HitEventData[]>();
 constructor(private readonly epoch:string){}
 confirm(tick:number,hits:HitEventData[]):void{this.confirmed.set(tick,structuredClone(hits));}
 handled(tick:number,ordinal:number,hit:HitEventData):boolean{return this.shown.has(impactId(this.epoch,tick,ordinal,hit));}
 project(head:number,settled:number,events:(tick:number)=>{hits:HitEventData[]}|undefined,include:(hit:HitEventData,tick:number,ordinal:number)=>boolean=()=>true):ImpactCue[]{
  for(const [id,t]of this.shown)if(t<head-256)this.shown.delete(id);
  for(const t of this.confirmed.keys())if(t<head-64)this.confirmed.delete(t);
  const cues:ImpactCue[]=[];
  for(let tick=Math.max(0,head-LIFE+1);tick<=head;tick++){
   // A newer authoritative checkpoint may prune speculative outputs. Only
   // explicitly confirmed contacts survive that boundary, never old guesses.
   const hits=this.confirmed.get(tick)??(tick>settled?events(tick)?.hits:undefined);
   for(const [ordinal,h]of(hits??[]).entries()){
    if(!include(h,tick,ordinal)||!Number.isFinite(h.worldX)||!Number.isFinite(h.worldY))continue;
    const id=impactId(this.epoch,tick,ordinal,h);this.shown.set(id,tick);
    cues.push({id,x:h.impactPoint?.x??h.worldX,y:h.impactPoint?.y??h.worldY,age:head-tick,contact:h.contact});
   }
  }
  return cues;
 }
}
