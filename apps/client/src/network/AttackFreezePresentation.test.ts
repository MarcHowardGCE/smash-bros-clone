import {it,expect} from 'vitest';
import {GameEngine} from '@smash/engine/simulation';
import {AttackFreezePresentation} from './AttackFreezePresentation.js';
const fixture=()=>{const players=new GameEngine({playerIds:['a','b']}).getSnapshot(0,{}).players;Object.assign(players.a!,{state:'ATTACK',currentMoveId:'FORWARD_SMASH',stateFrame:24,chargeFrames:5,hitlagFramesRemaining:16});return players;};
const hit={attackerId:'a',defenderId:'b',moveId:'FORWARD_SMASH'} as any;
it('holds the drawn frame and charge through a same-contact rollback while preserving gameplay fields and source history',()=>{
 const f=new AttackFreezePresentation(),a=fixture(),events=(t:number)=>t===100?{hits:[hit]}:undefined;f.project(a,105,events);
 const source=fixture();Object.assign(source.a!,{stateFrame:19,chargeFrames:0,hitlagFramesRemaining:9,x:700});const shown=structuredClone(source);f.project(shown,106,events);
 expect(shown.a).toMatchObject({stateFrame:24,chargeFrames:5,hitlagFramesRemaining:9,x:700});expect(source.a).toMatchObject({stateFrame:19,chargeFrames:0});
 shown.a!.hitlagFramesRemaining=0;shown.a!.stateFrame=20;f.project(shown,107,events);expect(shown.a!.stateFrame).toBe(20);
});
it.each(['new-contact','stock','state','damage','expired','reset','unknown'])('does not preserve an obsolete pose after %s',change=>{
 const f=new AttackFreezePresentation(),a=fixture(),events=(t:number)=>t===100?{hits:[hit]}:undefined;f.project(a,105,events);const b=fixture();b.a!.stateFrame=19;b.a!.chargeFrames=0;b.a!.hitlagFramesRemaining=9;
 if(change==='stock')b.a!.stocks--;if(change==='state')b.a!.currentMoveId='JAB' as any;if(change==='damage')b.a!.percent++;if(change==='reset')f.clear();
 const t=change==='expired'?130:106;f.project(b,t,change==='new-contact'?n=>n===106||n===100?{hits:[hit]}:undefined:change==='unknown'?()=>undefined:events);expect(b.a!.stateFrame).toBe(19);
});

it('retains the pose when rollback replaces the contact with an earlier tick, but permits a later new contact',()=>{
 const f=new AttackFreezePresentation(),a=fixture();f.project(a,4585,t=>t===4584?{hits:[hit]}:undefined);
 const b=fixture();Object.assign(b.a!,{stateFrame:19,chargeFrames:0,hitlagFramesRemaining:9});f.project(b,4586,t=>t===4579?{hits:[hit]}:undefined);
 expect(b.a).toMatchObject({stateFrame:24,chargeFrames:5,hitlagFramesRemaining:9});
 const next=fixture();Object.assign(next.a!,{stateFrame:5,chargeFrames:0,hitlagFramesRemaining:8});f.project(next,4590,t=>t===4590||t===4579?{hits:[hit]}:undefined);expect(next.a!.stateFrame).toBe(5);
});

it('retains a retimed later contact with corrected charge and longer actual hitlag without replaying a new hit',()=>{
 const f=new AttackFreezePresentation(),a=fixture();f.project(a,105,t=>t===100?{hits:[hit]}:undefined);
 const b=fixture();Object.assign(b.a!,{stateFrame:27,chargeFrames:8,hitlagFramesRemaining:19});f.project(b,106,t=>t===103?{hits:[hit]}:undefined);
 expect(b.a).toMatchObject({stateFrame:24,chargeFrames:5,hitlagFramesRemaining:19});
});
