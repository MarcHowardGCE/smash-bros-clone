import {it,expect} from 'vitest';
import {NegotiationInputs} from './NegotiationInputs.js';
const sample=(held=0,pressed=0,released=0)=>({playerId:'a',tick:0,seq:0,held,pressed,released});
it('preserves a brief direction hold and its release after a long negotiation',()=>{
 const q=new NegotiationInputs();for(let n=0;n<30;n++)q.capture(sample());q.capture(sample(2,2));for(let n=0;n<3;n++)q.capture(sample(2));q.capture(sample(0,0,2));for(let n=0;n<30;n++)q.capture(sample());
 const replay=[];while(q.size)replay.push(q.take(sample())!);expect(replay.map(s=>s.held)).toEqual([2,2,2,2,0,0]);expect(replay.filter(s=>s.pressed===2)).toHaveLength(1);expect(replay.filter(s=>s.released===2)).toHaveLength(1);
});
it('preserves button source fields, analog return to neutral and input order',()=>{
 const q=new NegotiationInputs(),a={...sample(16,16),faceAttackHeld:true,faceAttackPressed:true,cStickTilt:false,stickX:.8};q.capture(a);q.capture({...sample(0,0,16),faceAttackHeld:false,stickX:0});a.held=0;
 expect(q.take(sample())).toMatchObject({held:16,faceAttackHeld:true,faceAttackPressed:true,stickX:.8});expect(q.take(sample())).toMatchObject({released:16,faceAttackHeld:false,stickX:0});
});
it('queues fresh live edges behind pending samples and returns to the direct path at idle',()=>{
 const q=new NegotiationInputs();q.capture(sample(4,4));q.capture(sample(0,0,4));expect(q.take(sample(16,16))).toMatchObject({pressed:4});expect(q.take(sample(0,0,16))).toMatchObject({released:4});const seen=[];while(q.size)seen.push(q.take(sample())!);expect(seen.some(s=>s.pressed===16)).toBe(true);expect(seen.some(s=>s.released===16)).toBe(true);const live=sample(2,2);expect(q.take(live)).toBe(live);
});
it('fails closed on overflow and clears stale input at a boundary',()=>{
 const q=new NegotiationInputs();for(let n=0;n<512;n++)expect(q.capture(sample(2))).toBe(true);expect(q.capture(sample(2))).toBe(false);expect(q.overflowed).toBe(true);expect(q.take(sample())).toBeUndefined();q.clear();expect(q.size).toBe(0);expect(q.take(sample())).toEqual(sample());
});

it('does not keep a fresh attack behind a direction still held through negotiation',()=>{const q=new NegotiationInputs();q.capture(sample(2,2));for(let n=0;n<25;n++)q.capture(sample(2));expect(q.take(sample(2))).toMatchObject({pressed:2});expect(q.take({...sample(18,16),faceAttackHeld:true,faceAttackPressed:true})).toMatchObject({pressed:16,faceAttackHeld:true});expect(q.size).toBe(0);});

it('does not delay a fresh right-stick attack behind the same analog direction',()=>{const q=new NegotiationInputs();q.capture({...sample(2,2),stickX:.8});for(let n=0;n<25;n++)q.capture({...sample(2),stickX:.8});q.take({...sample(2),stickX:.8});const live={...sample(18,16),stickX:.9,cStickX:1,rightStickHeld:true,faceAttackHeld:false};expect(q.take(live)).toBe(live);expect(q.size).toBe(0);});

it('does not manufacture held or neutral backlog while draining successive Shield edges',()=>{
 const q=new NegotiationInputs();
 for(const [held,pressed,released] of [[64,64,0],[0,0,64],[64,64,0]]){
  q.capture(sample(held,pressed,released));expect(q.take(sample(held))).toMatchObject({held,pressed,released});expect(q.size).toBe(0);
 }
});
it('retains analog and independent Attack source changes during an edge drain',()=>{
 for(const live of [{...sample(2),stickX:.9},{...sample(16),faceAttackHeld:false,rightStickHeld:true}]){
  const q=new NegotiationInputs();q.capture({...sample(live.held,live.held),stickX:.8,faceAttackHeld:true,rightStickHeld:true});q.take(live);expect(q.size).toBe(1);expect(q.take(live)).toEqual(live);
 }
});
