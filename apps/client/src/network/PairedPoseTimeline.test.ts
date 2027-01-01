import {it,expect} from 'vitest';
import {MoveId,PlayerStateEnum as S,type HitEventData} from '@smash/shared';
import {GameEngine} from '@smash/engine/simulation';
import {PairedPoseTimeline} from './PairedPoseTimeline.js';
function fixture(move=MoveId.UP_THROW){
 const snapshot=new GameEngine({playerIds:['a','b']}).getSnapshot(0,{});snapshot.tick=15;
 Object.assign(snapshot.players.a!,{state:S.ATTACK,currentMoveId:move,isGrabbing:true,grabbedPlayerId:'b',facing:1});
 Object.assign(snapshot.players.b!,{state:S.HITSTUN,stateFrame:5});
 const contact=structuredClone(snapshot.players);contact.b!.stateFrame=0;contact.a!.facing=-1;
 const hit:HitEventData={attackerId:'a',defenderId:'b',moveId:move,damage:3,knockbackMagnitude:5,worldX:640,worldY:472};
 const events=(tick:number)=>tick===10?{hits:[hit]}:undefined;
 return {snapshot,contact,hit,events,timeline:new PairedPoseTimeline('one')};
}
it('selects a throw at simulation age and the contact facing, rather than receipt time or current facing',()=>{
 const f=fixture(),cue=f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('b')!.pairedPose!;
 expect(cue).toMatchObject({move:MoveId.UP_THROW,age:5,facing:-1,ownerId:'a'});
 expect(f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('b')!.pairedPose).toEqual(cue);
});
it('advances pummel recoil from frozen FSM frames, not wall-clock ticks',()=>{
 const f=fixture(MoveId.PUMMEL);Object.assign(f.snapshot.players.b!,{state:S.GRAB_HOLDING,stateFrame:24});
 Object.assign(f.contact.b!,{state:S.GRAB_HOLDING,stateFrame:20});
 const cue=()=>f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('b')!.pairedPose;
 expect(cue()?.age).toBe(4);f.snapshot.tick++;expect(cue()?.age).toBe(4);
 f.snapshot.players.b!.stateFrame++;expect(cue()?.age).toBe(5);
});
it('expires completed or interrupted reactions and never turns an idle victim back into a throw pose',()=>{
 const f=fixture();f.timeline.confirm(10,[f.hit],()=>f.contact);
 Object.assign(f.snapshot.players.b!,{state:S.IDLE,stateFrame:0});
 expect(f.timeline.project(f.snapshot,10,f.events,()=>undefined).get('b')!.pairedPose).toBeUndefined();
 Object.assign(f.snapshot.players.b!,{state:S.HITSTUN,stateFrame:18});
 expect(f.timeline.project(f.snapshot,10,f.events,()=>undefined).get('b')!.pairedPose).toBeUndefined();
});
it('hands a predicted cue to confirmation without restarting its age when older checkpoints are pruned',()=>{
 const f=fixture(),before=f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('b')!.pairedPose;
 f.timeline.confirm(10,[f.hit],()=>f.contact);
 expect(f.timeline.project(f.snapshot,10,()=>undefined,()=>undefined).get('b')!.pairedPose).toEqual(before);
});
it('removes invalidated speculative cues after replay and lets a newer ordinary hit interrupt a throw',()=>{
 const f=fixture();expect(f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('b')!.pairedPose).toBeDefined();
 expect(f.timeline.project(f.snapshot,0,()=>undefined,()=>f.contact).get('b')!.pairedPose).toBeUndefined();
 const events=(tick:number)=>tick===12?{hits:[{...f.hit,moveId:MoveId.JAB}]}:f.events(tick);
 expect(f.timeline.project(f.snapshot,0,events,()=>f.contact).get('b')!.pairedPose).toBeUndefined();
});
it('discards obsolete speculative outputs covered by an authority anchor without a matching confirmed event',()=>{
 const f=fixture();expect(f.timeline.project(f.snapshot,10,f.events,()=>f.contact).get('b')!.pairedPose).toBeUndefined();
});
it('pins the holder release only on its real release ticks and ignores future confirmation',()=>{
 const f=fixture();f.snapshot.tick=10;f.snapshot.players.b!.stateFrame=0;
 expect(f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('a')!.pairedRelease?.age).toBe(0);
 f.snapshot.tick=12;expect(f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('a')!.pairedRelease).toBeUndefined();
 f.timeline.confirm(30,[f.hit],()=>undefined);expect(f.timeline.project(f.snapshot,30,()=>undefined,()=>undefined).get('b')!.pairedPose).toBeUndefined();
});

it('prefers a settled interruption before the next checkpoint reaches that tick',()=>{
 const f=fixture();f.timeline.confirm(10,[{...f.hit,moveId:MoveId.JAB}],()=>f.contact);
 expect(f.timeline.project(f.snapshot,0,f.events,()=>f.contact).get('b')!.pairedPose).toBeUndefined();
});
