import {expect,it} from 'vitest';
import {INPUT_BITS as B} from '@smash/shared';
import {TickInputScheduler} from './TickInputScheduler.js';
import {parseTickCommand} from './TickCommandValidation.js';
import type {TickCommand} from './TickInputHistory.js';
function command(tick:number,id='a'):TickCommand{return {version:2,epoch:'one',playerId:id,tick,seq:100+tick,input:{tick,seq:100+tick,playerId:id,held:0,pressed:0,released:0}};}

it.each([2,3,4])('keeps delayed/reordered commands on their own ticks for %i participants',count=>{
 const ids=['a','b','c','d'].slice(0,count),s=new TickInputScheduler('one',ids);
 for(const tick of [2,0,1])for(const id of ids){const c=command(tick,id);c.input.held=tick===0?B.ATTACK:0;c.input.pressed=tick===0?B.ATTACK:0;c.input.released=tick===1?B.ATTACK:0;expect(s.receive(id,c)).toBe('accepted');}
 for(let tick=0;tick<3;tick++)for(const {input,predicted}of s.consume(tick).values()){
  expect(predicted).toBe(false);expect(input.pressed).toBe(tick===0?B.ATTACK:0);expect(input.released).toBe(tick===1?B.ATTACK:0);
 }
});
it('predicts held input without repeating edges or inventing confirmations, then expires',()=>{
 const s=new TickInputScheduler('one',['a'],0,2),c=command(0);
 Object.assign(c.input,{held:B.ATTACK,pressed:B.ATTACK,faceAttackPressed:true,faceAttackHeld:true,smashAttack:true,rightStickHeld:true});
 s.receive('a',c);s.consume(0);
 for(const tick of [1,2])expect(s.consume(tick).get('a')).toMatchObject({predicted:true,input:{held:B.ATTACK,pressed:0,released:0,faceAttackPressed:false,smashAttack:false,seq:-1}});
 expect(s.consume(3).get('a')!.input.held).toBe(0);
});
it('flags the earliest late tick for replay without shifting its attack into the present',()=>{
 const s=new TickInputScheduler('one',['a']);for(let t=0;t<4;t++)s.consume(t);
 const c=command(2);c.input.pressed=B.ATTACK;c.input.held=B.ATTACK;
 expect(s.receive('a',c)).toBe('accepted');expect(s.receive('a',command(1))).toBe('accepted');
 expect(s.receive('a',c)).toBe('duplicate');expect(s.drainCorrectionTick()).toBe(1);expect(s.drainCorrectionTick()).toBeUndefined();
 expect(s.consume(4).get('a')!.input.pressed).toBe(0);
});
it.each([true,false])('preserves face/right-stick release order (face first: %s)',faceFirst=>{
 const s=new TickInputScheduler('one',['a']);
 const frames=[command(0),command(1),command(2)];
 Object.assign(frames[0]!.input,{held:B.ATTACK,pressed:B.ATTACK,faceAttackHeld:true,faceAttackPressed:true,rightStickHeld:true,cStickX:1,stickX:-1,cStickTilt:false});
 Object.assign(frames[1]!.input,{held:B.ATTACK,faceAttackHeld:!faceFirst,faceAttackPressed:false,rightStickHeld:faceFirst,cStickX:faceFirst?1:0,stickX:-1});
 Object.assign(frames[2]!.input,{released:B.ATTACK,faceAttackHeld:false,rightStickHeld:false});
 for(const frame of frames.reverse())expect(s.receive('a',frame)).toBe('accepted');
 for(let t=0;t<3;t++)expect(s.consume(t).get('a')!.input).toStrictEqual(frames.find(f=>f.tick===t)!.input);
});
it('rejects nonconsecutive consumption',()=>{const s=new TickInputScheduler('one',['a']);expect(()=>s.consume(1)).toThrow();s.consume(0);expect(()=>s.consume(0)).toThrow();});
it('validates all controller fields and detaches the decoded command',()=>{
 const c=command(0);Object.assign(c.input,{jumpButtons:3,smashSensitivity:-1,cStickTilt:true,stickX:-1,stickY:1,cStickX:0,cStickY:0,smashAttack:false,faceAttackHeld:true,faceAttackPressed:true,rightStickHeld:false});
 const parsed=parseTickCommand(c)!;expect(parsed).toStrictEqual(c);parsed.input.held=3;expect(c.input.held).toBe(0);
});
it.each([
 ['jumpButtons',4],['jumpButtons','1'],['smashSensitivity',2],['faceAttackHeld',1],['faceAttackPressed','yes'],
 ['rightStickHeld',null],['smashAttack',0],['cStickTilt',[]],['stickX',NaN],['stickY',Infinity],
 ['cStickX',1.01],['cStickY','0'],['held',4096],['pressed',-1],['released',0.5],['attackAim',{}],['unknown',true],
])('rejects malformed or server-owned input %s', (key,value)=>{
 const c=command(0);Object.assign(c.input,{[key]:value});expect(parseTickCommand(c)).toBeUndefined();
 const s=new TickInputScheduler('one',['a']);expect(s.receive('a',c)).toBe('invalid');expect(s.consume(0).get('a')!.predicted).toBe(true);
});
it('rejects accessors without evaluating them',()=>{let calls=0;const c=command(0);Object.defineProperty(c.input,'stickX',{enumerable:true,get(){calls++;return 0;}});expect(parseTickCommand(c)).toBeUndefined();expect(calls).toBe(0);});

it('preserves a short press and release in the same logical tick',()=>{
 const s=new TickInputScheduler('one',['a']),c=command(0);c.input.pressed=B.JUMP;c.input.released=B.JUMP;
 expect(s.receive('a',c)).toBe('accepted');expect(s.consume(0).get('a')!.input).toMatchObject({held:0,pressed:B.JUMP,released:B.JUMP});
 expect(s.getCommand('a',0)!.input.released).toBe(B.JUMP);
});
