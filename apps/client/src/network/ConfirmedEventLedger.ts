import type {HitEventData} from '@smash/shared';

/** Client-only metadata; never sent as authoritative hit data. */
export type PresentedHitEvent=HitEventData & {presentation?:{tick:number;ageTicks:number;contactVisuals:boolean;ordinal?:number}};
// Provisional presentation budget, not a gameplay or Ultimate timing rule.
export const CONTACT_VISUAL_MAX_AGE=12;

/** Settled server effects only. Replay never invokes audio, particles or camera shake. */
export class ConfirmedEventLedger {
  private highTick:number;
  private pending:{tick:number;ordinal:number;hit:HitEventData}[]=[];
  constructor(private readonly epoch:string,private readonly roster:readonly string[],startTick:number){this.highTick=startTick;}
  accept(packet:unknown):boolean{
    const p=packet as {version?:number;epoch?:string;tick?:number;hits?:HitEventData[]};
    if(!p||p.version!==2||p.epoch!==this.epoch||!Number.isSafeInteger(p.tick)||p.tick!<=this.highTick||!Array.isArray(p.hits)||p.hits.length>64)return false;
    if(!p.hits.every(h=>h&&this.roster.includes(h.attackerId)&&this.roster.includes(h.defenderId)&&typeof h.moveId==='string'&&h.moveId.length<=128
        &&(h.contact===undefined||['light','heavy','block','parry'].includes(h.contact))
        &&(h.impactPoint===undefined||[h.impactPoint?.x,h.impactPoint?.y].every(Number.isFinite))
        &&[h.damage,h.knockbackMagnitude,h.worldX,h.worldY].every(Number.isFinite)))return false;
    // Socket.IO preserves packet order. The tick watermark also rejects delayed duplicates
    // after draining, without an unbounded set of played effect IDs.
    this.highTick=p.tick!;
    this.pending.push(...structuredClone(p.hits).map((hit,ordinal)=>({tick:p.tick!,ordinal,hit})));
    if(this.pending.length>256)this.pending.splice(0,this.pending.length-256);
    return true;
  }
  drain(shownTick?:number,includeOrdinal=false):PresentedHitEvent[]{
    const hits=this.pending;this.pending=[];
    return hits.map(({tick,ordinal,hit})=>{
      if(shownTick===undefined)return hit;
      const ageTicks=Math.max(0,shownTick-tick);
      return {...hit,presentation:{tick,ageTicks,contactVisuals:shownTick>=tick&&ageTicks<=CONTACT_VISUAL_MAX_AGE,...(includeOrdinal?{ordinal}:{})}};
    });
  }
}
