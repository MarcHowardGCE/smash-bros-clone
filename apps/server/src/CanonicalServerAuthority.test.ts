import{it,expect,vi}from'vitest';

import {encode,decode} from '@msgpack/msgpack';
import{CanonicalServerAuthority}from'./CanonicalServerAuthority.js';
import{GameEngine}from'./GameEngine.js';
import{checkpointFingerprint,type TickCommand}from'@smash/engine';
import{INPUT_BITS as B,PlayerStateEnum as S,type CharacterId}from'@smash/shared';
const fighters:CharacterId[]=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
function command(id:string,tick:number,bits=0):TickCommand{return{version:2,epoch:'one',playerId:id,tick,seq:tick-1,input:{playerId:id,tick,seq:tick-1,held:bits,pressed:bits,released:0}};}
function setup(fighter:CharacterId='all-rounder',facing:1|-1=1){const engine=new GameEngine({playerIds:['a','b'],characterIds:{a:fighter}}),cp=engine.createCheckpoint();for(const[i,id]of ['a','b'].entries())Object.assign(cp.data.state.players[id]!,{x:640+i*30*facing,y:472,vx:0,vy:0,state:S.IDLE,stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,artCue:undefined,facing:i===0?facing:-facing});engine.restoreCheckpoint(cp);return{engine,cp};}
for(const fighter of fighters)for(const facing of [-1,1]as const)it(`${fighter} ${facing}: late attack converges at committed frontier without duplicate hits`,()=>{
 const{engine,cp}=setup(fighter,facing),authority=new CanonicalServerAuthority(cp,'one'),expected=new Map([[0,cp]]);let hitCount=0;
 for(let tick=1;tick<=50;tick++){
  const a=command('a',tick),b=command('b',tick,tick===5?B.ATTACK:0);engine.tickGame(new Map([['a',a.input],['b',b.input]]));engine.clearHitEvents();engine.getKOEvents();expected.set(tick,engine.createCheckpoint());
  expect(authority.receive('a',a)).toBe('accepted');if(tick>6)expect(authority.receive('b',command('b',tick-6,tick-6===5?B.ATTACK:0))).toBe('accepted');
  const frame=authority.step();hitCount+=frame.events.reduce((sum,event)=>sum+event.hits.length,0);
  expect(checkpointFingerprint(frame.simulation)).toBe(checkpointFingerprint(expected.get(authority.settledTick)));
 }
 expect(authority.settledTick).toBe(44);expect(hitCount).toBe(1);
});
function nearKO(){const{engine,cp}=setup();Object.assign(cp.data.state.players.b!,{x:640,y:815,vy:20,state:S.AIRBORNE,isGrounded:false,stocks:1,hasDoubleJump:true});engine.restoreCheckpoint(cp);return cp;}
it('does not commit a tentative loss that a late double jump cancels',()=>{
 const authority=new CanonicalServerAuthority(nearKO(),'one');
 for(let tick=1;tick<=20;tick++){
  authority.receive('a',command('a',tick));if(tick>4)authority.receive('b',command('b',tick-4,tick-4===1?B.JUMP:0));
  const frame=authority.step();expect(frame.simulation.data.state.matchPhase).not.toBe('result');expect(frame.simulation.data.state.players.b!.stocks).toBe(1);expect(frame.events.flatMap(e=>e.kos)).toHaveLength(0);
 }
});
it('settles an actual KO only after the late window and rejects subsequent rewrites',()=>{
 const authority=new CanonicalServerAuthority(nearKO(),'one');let firstResult=0,kos=0;
 for(let tick=1;tick<=15;tick++){authority.receive('a',command('a',tick));const frame=authority.step();kos+=frame.events.flatMap(e=>e.kos).length;if(frame.simulation.data.state.matchPhase==='result'&&!firstResult)firstResult=tick;}
 expect(firstResult).toBeGreaterThanOrEqual(13);expect(kos).toBe(1);expect(authority.anchor().simulation.data.state.winnerId).toBe('a');const before=checkpointFingerprint(authority.anchor());expect(authority.receive('b',command('b',1,B.JUMP))).toBe('too-old');expect(checkpointFingerprint(authority.anchor())).toBe(before);
});

it('rejects a behind-clock throw-direction edge while preserving the same edge inside the late-input budget',()=>{
 const authority=new CanonicalServerAuthority(setup().cp,'one');
 // At sampling time server tick was 100. Eight ticks of transit exhaust the
 // budget for tick 94, but not for tick 104. Published history stays immutable.
 for(let tick=1;tick<=108;tick++)authority.step();
 const before=checkpointFingerprint(authority.anchor());
 expect(authority.receive('a',command('a',94,B.DOWN))).toBe('too-old');
 expect(checkpointFingerprint(authority.anchor())).toBe(before);
 expect(authority.receive('a',command('a',104,B.DOWN))).toBe('accepted');
 authority.step();
});

it('keeps future bounds during a server stall and accepts the original command after time catches up',()=>{
 const authority=new CanonicalServerAuthority(setup().cp,'one');
 for(let tick=1;tick<=100;tick++)authority.step();
 // A six-tick lead is valid at receipt; extrapolating another 100 ms while
 // authority is stalled puts a subsequent edge outside its eight-tick bound.
 expect(authority.receive('a',command('a',106,B.LEFT))).toBe('accepted');
 const future=command('a',112,B.RIGHT),before=checkpointFingerprint(authority.anchor());
 expect(authority.receive('a',future)).toBe('too-future');
 expect(checkpointFingerprint(authority.anchor())).toBe(before);
 for(let tick=101;tick<=108;tick++)authority.step();
 expect(authority.receive('a',future)).toBe('accepted');
 expect(authority.receive('a',future)).toBe('duplicate');
});

it('recovers an unchanged too-future up throw through the retry queue with one settled hit',async()=>{
 // Source-only cross-package integration: keep client source out of the server build graph.
 const clientSource=new URL('../../client/src/network/CanonicalCommandRetry.ts',import.meta.url).href;
 const {CanonicalCommandRetry}=await import(/* @vite-ignore */ clientSource);
 vi.useFakeTimers();try{
  const authority=new CanonicalServerAuthority(setup().cp,'one');for(let i=0;i<100;i++)authority.step();
  expect(authority.receive('a',command('a',94,B.GRAB))).toBe('accepted');
  const sent:Uint8Array[]=[],results:string[]=[];
  const retry=new CanonicalCommandRetry((bytes:Uint8Array,ack?:((result:unknown)=>void))=>{sent.push(bytes.slice());const result=authority.receive('a',decode(bytes));results.push(result);ack?.({ok:result==='accepted'||result==='duplicate',result});});
  const original=command('a',112,B.UP);retry.send(encode(original));
  vi.advanceTimersByTime(50);expect(results).toEqual(['too-future','too-future']);
  for(let i=0;i<8;i++)authority.step();vi.advanceTimersByTime(149);expect(results).toEqual(['too-future','too-future']);vi.advanceTimersByTime(1);
  expect(results).toEqual(['too-future','too-future','accepted']);
  expect(sent.every(bytes=>JSON.stringify(decode(bytes))===JSON.stringify(original))).toBe(true);
  let throws=0;for(let i=0;i<60;i++)throws+=authority.step().events.flatMap(e=>e.hits).filter(h=>h.moveId==='UP_THROW').length;
  expect(throws).toBe(1);expect(retry.size).toBe(0);expect(authority.receive('a',original)).toBe('duplicate');
  vi.advanceTimersByTime(1000);expect(sent).toHaveLength(3);
 }finally{vi.useRealTimers();}
});




it('compares a logical tick583-to597 boundary only in an explicitly larger candidate window',()=>{
 const cp=new GameEngine({playerIds:['a','b','c','d']}).createCheckpoint(),baseline=new CanonicalServerAuthority(cp,'one',12),candidate=new CanonicalServerAuthority(cp,'one',16),reference=new CanonicalServerAuthority(cp,'one',16),jump=command('a',583,B.JUMP);
 for(let tick=1;tick<=597;tick++){if(tick===583)expect(reference.receive('a',jump)).toBe('accepted');baseline.step();candidate.step();reference.step();}
 const committed=checkpointFingerprint(baseline.anchor());expect(baseline.receive('a',jump)).toBe('too-old');expect(checkpointFingerprint(baseline.anchor())).toBe(committed);expect(candidate.receive('a',jump)).toBe('accepted');expect(candidate.receive('a',jump)).toBe('duplicate');
 for(let tick=598;tick<=600;tick++){candidate.step();reference.step();expect(checkpointFingerprint(candidate.anchor())).toBe(checkpointFingerprint(reference.anchor()));}
 expect(candidate.settledTick).toBe(584);expect(candidate.anchor().simulation.data.state.players.a!.state).toBe(S.JUMPSQUAT);
});
