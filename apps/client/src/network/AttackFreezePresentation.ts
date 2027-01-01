import type {PlayerState,HitEventData} from '@smash/shared';
/** Retain only the drawn attack pose through continuous same-contact hitlag.
 * Gameplay/checkpoints, positions, counters and new contacts remain untouched. */
export class AttackFreezePresentation {
 private previous=new Map<string,{tick:number;key:string;contactTick:number;identity:string;player:PlayerState}>();
 clear(){this.previous.clear();}
 project(players:Record<string,PlayerState&{pairedPose?:unknown;pairedRelease?:unknown}>,tick:number,events:(tick:number)=>{hits:HitEventData[]}|undefined,tickFor:(id:string)=>number=()=>tick):void{
  const next=new Map<string,{tick:number;key:string;contactTick:number;identity:string;player:PlayerState}>(),cache=new Map<number,{hits:HitEventData[]}|undefined>();
  for(const [id,p]of Object.entries(players)){
   if(!['ATTACK','AIR_ATTACK'].includes(p.state)||!p.currentMoveId||p.hitlagFramesRemaining<=0||p.isKnockedOut||p.isGrabbing||p.pairedPose||p.pairedRelease)continue;
   const shownTick=tickFor(id);let key:string|undefined,contactTick=-1,identity='';
   for(let t=shownTick;t>=Math.max(0,shownTick-30)&&!key;t--){if(!cache.has(t))cache.set(t,events(t));for(const [ordinal,h]of(cache.get(t)?.hits??[]).entries())if(h.attackerId===id||h.defenderId===id){contactTick=t;identity=JSON.stringify([ordinal,h.attackerId,h.defenderId,h.moveId]);key=JSON.stringify([t,identity]);break;}}
   if(!key)continue;const before=this.previous.get(id),b=before?.player,delta=before?shownTick-before.tick:Infinity;
   const oldStillPresent=before&&(events(before.contactTick)?.hits??[]).some((h,ordinal)=>JSON.stringify([ordinal,h.attackerId,h.defenderId,h.moveId])===before.identity);
   const retimed=before&&b&&identity===before.identity&&!oldStillPresent&&p.stateFrame-p.chargeFrames===b.stateFrame-b.chargeFrames;
   if(before&&b&&(key===before.key||retimed)&&delta>=0&&delta<b.hitlagFramesRemaining&&p.state===b.state&&p.currentMoveId===b.currentMoveId&&p.stocks===b.stocks&&p.percent===b.percent&&p.shieldHealth===b.shieldHealth){
    p.stateFrame=b.stateFrame;p.chargeFrames=b.chargeFrames;
   }
   next.set(id,{tick:shownTick,key,contactTick,identity,player:structuredClone(p)});
  }
  this.previous=next;
 }
}
