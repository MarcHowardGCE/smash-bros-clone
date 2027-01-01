import type {HitEventData,MoveId,PlayerState,StateSnapshot} from '@smash/shared';

export interface PairedPoseCue {id:string;move:MoveId;ownerId:string;facing:1|-1;age:number}
export interface PairedPoseFields {poseTimelineTick?:number;pairedPose?:PairedPoseCue;pairedRelease?:PairedPoseCue}
type Context={facing:1|-1;state:string;frame:number};
type Event={tick:number;ordinal:number;hit:HitEventData;context?:Context};
type Sample=(tick:number)=>Record<string,PlayerState>|undefined;
const throws=new Set(['FORWARD_THROW','BACK_THROW','UP_THROW','DOWN_THROW']);
/** Reversible art only. Confirmed effects/audio are dispatched by a separate ledger. */
export class PairedPoseTimeline {
 private readonly confirmed=new Map<number,Event[]>();
 constructor(private readonly epoch:string){}
 confirm(tick:number,hits:HitEventData[],sample:Sample):void{
  const players=sample(tick);
  this.confirmed.set(tick,hits.map((hit,ordinal)=>({tick,ordinal,hit:{...hit},context:this.context(players,hit)})));
  for(const t of this.confirmed.keys())if(t<tick-32)this.confirmed.delete(t);
 }
 private context(players:Record<string,PlayerState>|undefined,hit:HitEventData):Context|undefined{
  const a=players?.[hit.attackerId],v=players?.[hit.defenderId];
  return a&&v?{facing:a.facing,state:v.state,frame:v.stateFrame}:undefined;
 }
 project(snapshot:StateSnapshot,committedTick:number,eventsAt:(tick:number)=>{hits:HitEventData[]}|undefined,sample:Sample):Map<string,PairedPoseFields>{
  const fields=new Map(Object.keys(snapshot.players).map(id=>[id,{poseTimelineTick:snapshot.tick} as PairedPoseFields]));
  const latest=new Map<string,Event>();
  for(let tick=Math.max(0,snapshot.tick-31);tick<=snapshot.tick;tick++){
   const events=this.confirmed.get(tick)??(tick>committedTick?eventsAt(tick)?.hits.map((hit,ordinal)=>({tick,ordinal,hit} as Event)):undefined);
   for(const event of events??[])latest.set(event.hit.defenderId,event);
  }
  for(const event of latest.values()){
   const {hit,tick,ordinal}=event,owner=snapshot.players[hit.attackerId],victim=snapshot.players[hit.defenderId];
   if(!owner||!victim||(!throws.has(hit.moveId)&&hit.moveId!=='PUMMEL'))continue;
   const elapsed=snapshot.tick-tick;
   const context=this.context(sample(tick),hit)??event.context;
   const facing=context?.facing??victim.lastHitByFacing??owner.facing;
   const age=context?.state===victim.state?victim.stateFrame-context.frame:elapsed;
   const cue:PairedPoseCue={id:JSON.stringify([this.epoch,tick,ordinal,hit.attackerId,hit.defenderId,hit.moveId]),move:hit.moveId,ownerId:owner.id,facing,age};
   if(throws.has(hit.moveId)&&elapsed<2&&owner.state==='ATTACK'&&owner.currentMoveId===hit.moveId)
    fields.get(owner.id)!.pairedRelease={...cue,age:elapsed};
   const pummel=hit.moveId==='PUMMEL';
   const active=pummel?victim.state==='GRAB_HOLDING'&&owner.grabbedPlayerId===victim.id&&owner.currentMoveId==='PUMMEL':victim.state==='HITSTUN';
   if(active&&age>=0&&age<(pummel?8:18))fields.get(victim.id)!.pairedPose=cue;
  }
  return fields;
 }
}
