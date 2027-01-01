import type {PlayerState,HitEventData,StateSnapshot} from '@smash/shared';
type Sample=(tick:number)=>Record<string,PlayerState>|undefined;
const locomotion=new Set(['IDLE','WALK','DASH','RUN','RUN_BRAKE','RUN_TURN','CROUCH','AIRBORNE','DOUBLE_JUMP']);
/** Bounded remote-only historical catch-up, never a new simulation or hitlag timer.
 * Local interaction, stock changes and unavailable history always use the live head. */
export class RemoteRecovery {
 private previous:{tick:number;players:Record<string,PlayerState>}|undefined;
 private cursor:number|undefined;
 private lastHead=0;
 private fraction=0;
 private blended=new Set<string>();
 private seen=new Map<string,number>();
 readonly metrics={drops:0,contacts:0,aborts:0,maxLag:0,historicalProximityAborts:0,lastAbort:undefined as {reason:string;head:number;source:number;sourceAvailable:boolean}|undefined};
 clear(){this.previous=undefined;this.cursor=undefined;this.seen.clear();this.lastHead=0;this.fraction=0;this.blended.clear();this.metrics.lastAbort=undefined;}
 private abort(reason:string,head:number,available:boolean){if(this.cursor===undefined)return;this.metrics.aborts++;this.metrics.lastAbort={reason,head,source:this.cursor,sourceAvailable:available};this.cursor=undefined;this.fraction=0;}
 get tick(){return this.cursor;}
 fractionFor(id:string){return this.blended.has(id)?this.fraction:0;}
 project(snapshot:StateSnapshot,localId:string|null,sample:Sample,events:(tick:number)=>{hits:HitEventData[]}|undefined):number{
  this.blended.clear();
  const head=snapshot.tick;
  if(this.previous&&head<this.lastHead)this.clear();
  const prior=this.previous,live=snapshot.players;
  const remote=Object.values(live).filter(p=>p.id!==localId),local=localId?live[localId]:undefined;
  const unsafe=remote.some(p=>p.isKnockedOut||p.stocks!==(prior?.players[p.id]?.stocks??p.stocks)||
   (local&&Math.hypot(p.x-local.x,p.y-local.y)<180));
  let start:number|undefined,kind:'drops'|'contacts'='drops';
  if(prior&&!unsafe&&this.cursor===undefined){
   // Find the first real falling state close to the last visible platform edge.
   for(const p of remote){const before=prior.players[p.id],revised=sample(prior.tick)?.[p.id];
    if(!before?.isGrounded||!locomotion.has(before.state)||!revised||revised.y-before.y<16||Math.abs(p.x-before.x)>32)continue;
    for(let t=Math.max(0,head-24);t<=prior.tick;t++){const q=sample(t)?.[p.id];
     if(q&&!q.isGrounded&&locomotion.has(q.state)&&q.y>=before.y&&q.y-before.y<16&&Math.abs(q.x-before.x)<32){start=t;break;}}
   }
  }
  for(let t=Math.max(0,head-24);t<=head;t++)for(const [ordinal,h]of(events(t)?.hits??[]).entries()){
   const key=JSON.stringify([t,ordinal,h.attackerId,h.defenderId,h.moveId]);if(this.seen.has(key))continue;this.seen.set(key,t);
   if(!prior||unsafe||h.attackerId===localId||h.defenderId===localId)continue;
   // An active catch-up must not consume a newer contact then abort past it.
   // Advance only to a contact beyond the last displayed tick, never replay one.
   const handoff=this.cursor!==undefined&&head-this.cursor>=24&&t>this.cursor&&t>prior.tick;
   if(this.cursor!==undefined&&!handoff){if(t>this.cursor&&t>prior.tick)this.seen.delete(key);continue;}
   const at=sample(t),ids=[h.attackerId,h.defenderId];
   if(ids.every(id=>at?.[id]&&prior.players[id]&&(locomotion.has(prior.players[id]!.state)||(prior.players[id]!.state==='SHIELD'&&(prior.players[id]!.shieldReaction!=='hit'||handoff))||prior.players[id]!.state==='GRAB_HOLDING'||(prior.players[id]!.state==='ATTACK'&&!!prior.players[id]!.currentMoveId&&prior.players[id]!.currentMoveId===at[id]!.currentMoveId&&prior.players[id]!.stateFrame<=at[id]!.stateFrame))&&Math.hypot(at[id]!.x-prior.players[id]!.x,at[id]!.y-prior.players[id]!.y)<=64)&&ids.some(id=>(at?.[id]?.hitlagFramesRemaining??0)>0)){
    start=start===undefined?t:Math.min(start,t);kind='contacts';
   }
  }
  for(const [key,t]of this.seen)if(t<head-64)this.seen.delete(key);
  if(unsafe&&this.cursor!==undefined)this.abort('live-interaction-or-stock',head,!!sample(this.cursor));
  if(start!==undefined&&(start<head||(this.cursor!==undefined&&start===head))){this.cursor=start;this.fraction=0;this.metrics[kind]++;}
  else if(this.cursor!==undefined){
   const old=sample(this.cursor),delta=Math.max(0,head-this.lastHead);
   const frozen=Object.values(old??{}).some(p=>p.id!==localId&&p.hitlagFramesRemaining>0);
   const progress=Math.min(2,delta)*(frozen?1:1.5)+(frozen?0:this.fraction);
   let target=Math.min(head,this.cursor+Math.floor(progress));this.fraction=frozen?0:progress-Math.floor(progress);
   // A new contact between sampled frames must not be skipped by catch-up.
   for(let t=this.cursor+1;t<=target;t++)if(events(t)?.hits.some(h=>[h.attackerId,h.defenderId].some(id=>id!==localId&&(sample(t)?.[id]?.hitlagFramesRemaining??0)>0))){target=t;this.fraction=0;break;}
   // Show the last airborne sample before crossing a recorded landing. A
   // multi-tick head advance must not compress the final fall into the floor.
   for(let t=this.cursor+1;t<=target;t++){
    const before=sample(t-1),after=sample(t);
    if(Object.values(before??{}).some(p=>p.id!==localId&&!p.isGrounded&&locomotion.has(p.state)&&after?.[p.id]?.isGrounded&&locomotion.has(after[p.id]!.state))){
     target=t-1>this.cursor?t-1:t;this.fraction=0;break;
    }
   }
   this.cursor=target;
  }
  if(this.cursor!==undefined&&(head-this.cursor>24||!sample(this.cursor)))this.abort(head-this.cursor>24?'lag-budget':'missing-history',head,!!sample(this.cursor));
  if(this.cursor!==undefined&&local&&Object.values(sample(this.cursor)??{}).some(p=>p.id!==localId&&Math.hypot(p.x-local.x,p.y-local.y)<180)){
   this.metrics.historicalProximityAborts++;this.abort('historical-proximity',head,true);
  }
  const tick=this.cursor??head;
  this.metrics.maxLag=Math.max(this.metrics.maxLag,head-tick);
  this.previous={tick,players:structuredClone(tick===head?live:sample(tick)!)};this.lastHead=head;
  if(this.previous&&localId&&live[localId])this.previous.players[localId]=structuredClone(live[localId]!);
  if(this.cursor===head){this.cursor=undefined;this.fraction=0;}
  return tick;
 }
 /** Sub-tick positions only between adjacent, safe locomotion states. Poses stay discrete. */
 blend(players:Record<string,PlayerState>,localId:string|null,sample:Sample):void{
  if(this.cursor===undefined||this.fraction<=0)return;
  const base=sample(this.cursor),next=sample(this.cursor+1),local=localId?players[localId]:undefined;
  const safe=(p:PlayerState)=>locomotion.has(p.state)&&!p.isKnockedOut&&p.stocks>0&&!p.respawnTimer&&!p.invincibilityFrames&&!p.isGrabbing&&!p.grabbedPlayerId&&!p.hitlagFramesRemaining&&!p.hitstunFramesRemaining;
  for(const [id,p]of Object.entries(players)){
   if(id===localId)continue;const a=base?.[id],b=next?.[id];
   if(!a||!b||!safe(p)||!safe(a)||!safe(b)||a.state!==b.state||a.isGrounded!==b.isGrounded||a.stocks!==b.stocks||a.percent!==b.percent||Math.hypot(b.x-a.x,b.y-a.y)>24||(a.isGrounded&&Math.abs(b.y-a.y)>.001))continue;
   const x=p.x+(b.x-a.x)*this.fraction,y=p.y+(b.y-a.y)*this.fraction;
   if(local&&Math.hypot(x-local.x,y-local.y)<180)continue;
   players[id]={...p,x,y};this.blended.add(id);
  }
 }

}
