import {getCharacterStats} from '@smash/shared';
import type {HitEventData,PlayerState,StateSnapshot} from '@smash/shared';
type Sample=(tick:number)=>Record<string,PlayerState>|undefined;
const neutral=new Set(['IDLE','WALK','DASH','RUN','RUN_BRAKE','RUN_TURN','CROUCH']);
/** Per-actor cosmetic guard history. Never moves actors, rewinds peers or extends protection. */
export class GuardPlayback{
 private pending=new Map<string,{id:string;tick:number}>();
 private seen=new Map<string,number>();
 private active=new Map<string,{tick:number;fraction:number;head:number;from:number}>();
 private rendered=new Map<string,{tick:number;player:PlayerState}>();
 private previous:{tick:number;players:Record<string,{state:PlayerState['state']}>}|undefined;
 private shownShield=new Map<string,number>();
 readonly metrics={guards:0,guardHistoryMisses:0,guardSafetySkips:0,aborts:0,maxLag:0};
 private lastSkip:{id:string;tick:number;head:number;reason:string;peer?:string;distance?:number}|undefined;
 clear(){this.pending.clear();this.seen.clear();this.active.clear();this.rendered.clear();this.shownShield.clear();this.previous=undefined;this.lastSkip=undefined;}
 noteGuard(id:string,tick:number){if(!Number.isSafeInteger(tick)||tick<0)return;const key=JSON.stringify([id,tick]);if(this.pending.size>=32)this.pending.delete(this.pending.keys().next().value!);this.pending.set(key,{id,tick});}
 get oldestTick(){const ticks=[...this.active.values()].map(x=>x.tick);return ticks.length?Math.min(...ticks):undefined;}
 tickFor(id:string){return this.rendered.get(id)?.tick;}
 ids(){return new Set(this.rendered.keys());}
 status(){return {...this.metrics,lastSkip:this.lastSkip,active:[...this.rendered].map(([id,v])=>({id,tick:v.tick}))};}
 private unsafe(now:PlayerState,q:PlayerState,players:Record<string,PlayerState>,from:number,head:number,events:(tick:number)=>{hits:HitEventData[]}|undefined):{reason:string;peer?:string;distance?:number}|undefined{
  if(now.isKnockedOut||now.stocks<=0||now.stocks!==q.stocks||now.percent!==q.percent||now.respawnTimer||!now.isGrounded||!q.isGrounded||!neutral.has(now.state)||now.hitlagFramesRemaining||now.hitstunFramesRemaining||now.isGrabbing||now.grabbedPlayerId||Math.abs(now.vx)>.5||Math.abs(now.vy)>.5||now.facing!==q.facing||Math.hypot(now.x-q.x,now.y-q.y)>32)return {reason:'live-state'};
  for(const peer of Object.values(players)){if(peer.id===now.id||peer.isKnockedOut||peer.stocks<=0)continue;const hitbox=peer.activeHitbox;if(hitbox&&Math.hypot(now.x-(peer.x+hitbox.offsetX*peer.facing),now.y-(peer.y+hitbox.offsetY))<=hitbox.radius+getCharacterStats(now.characterId).hurtboxRadius)return {reason:'contact-reach',peer:peer.id};const distance=Math.min(Math.hypot(now.x-peer.x,now.y-peer.y),Math.hypot(q.x-peer.x,q.y-peer.y));if(distance<180)return {reason:'proximity',peer:peer.id,distance};}
  for(let t=from;t<=head;t++)if(events(t)?.hits.some(h=>h.attackerId===now.id||h.defenderId===now.id))return {reason:'contact'};
 }
 private reject(id:string,tick:number,head:number,reason:{reason:string;peer?:string;distance?:number},abort=false){this.lastSkip={id,tick,head,...reason};if(reason.reason==='proximity')this.metrics.guardSafetySkips++;if(reason.reason==='missing-history')this.metrics.guardHistoryMisses++;if(abort)this.metrics.aborts++;this.active.delete(id);}
 project(snapshot:StateSnapshot,localId:string|null,sample:Sample,events:(tick:number)=>{hits:HitEventData[]}|undefined,groupTick=snapshot.tick){
  const head=snapshot.tick;if(this.previous&&head<this.previous.tick)this.clear();this.rendered.clear();
  for(const [id,p]of Object.entries(snapshot.players))if(p.state==='SHIELD')this.shownShield.set(id,head);
  const prior=this.previous;const started=new Set<string>();
  for(const [key,cue]of this.pending){if(cue.tick>head)continue;this.pending.delete(key);if(head-cue.tick>24||this.seen.has(key))continue;this.seen.set(key,cue.tick);
   if(!prior||cue.id===localId||groupTick!==head||this.active.has(cue.id)||cue.tick>=prior.tick-1||cue.tick<=(this.shownShield.get(cue.id)??-1))continue;
   const before=prior.players[cue.id],now=snapshot.players[cue.id];if(!before||!now||!neutral.has(before.state))continue;
   const q=sample(cue.tick)?.[cue.id];if(!q){this.reject(cue.id,cue.tick,head,{reason:'missing-history'});continue;}
   if(q.state!=='SHIELD'||q.stateFrame!==0||q.shieldReaction==='hit'||q.shieldReaction==='parry'||q.hitlagFramesRemaining||q.shieldStunFrames)continue;
   const unsafe=this.unsafe(now,q,snapshot.players,cue.tick,head,events);if(unsafe){this.reject(cue.id,cue.tick,head,unsafe);continue;}
   this.active.set(cue.id,{tick:cue.tick,fraction:0,head,from:cue.tick});started.add(cue.id);this.metrics.guards++;
  }
  for(const [id,c]of this.active){
   if(groupTick!==head||id===localId){this.reject(id,c.tick,head,{reason:'group-priority'},true);continue;}
   if(!started.has(id)){const progress=Math.min(2,Math.max(0,head-c.head))*1.5+c.fraction;c.tick=Math.min(head,c.tick+Math.floor(progress));c.fraction=progress-Math.floor(progress);c.head=head;}
   if(head-c.tick>24){this.reject(id,c.tick,head,{reason:'lag-budget'},true);continue;}
   const q=sample(c.tick)?.[id],now=snapshot.players[id];if(!q||!now){this.reject(id,c.tick,head,{reason:'missing-history'},true);continue;}
   if(q.state!=='SHIELD'){this.active.delete(id);continue;}
   const unsafe=this.unsafe(now,q,snapshot.players,c.from,head,events);if(unsafe||q.shieldReaction==='hit'||q.shieldReaction==='parry'||q.hitlagFramesRemaining||q.shieldStunFrames){this.reject(id,c.tick,head,unsafe??{reason:'reaction'},true);continue;}
   this.rendered.set(id,{tick:c.tick,player:q});this.metrics.maxLag=Math.max(this.metrics.maxLag,head-c.tick);
  }
  for(const [key,tick]of this.seen)if(tick<head-64)this.seen.delete(key);
  this.previous={tick:head,players:Object.fromEntries(Object.entries(snapshot.players).map(([id,p])=>[id,{state:p.state}]))};
 }
 apply(players:Record<string,PlayerState>){for(const [id,{player:q}]of this.rendered){const p=players[id];if(!p)continue;players[id]={...p,state:q.state,stateFrame:q.stateFrame,isShielding:q.isShielding,shieldReaction:q.shieldReaction,shieldReactionFrame:q.shieldReactionFrame,shieldReleaseFrame:q.shieldReleaseFrame,shieldReleaseEligible:q.shieldReleaseEligible,artCue:q.artCue,artCueFrame:q.artCueFrame};}}
}
