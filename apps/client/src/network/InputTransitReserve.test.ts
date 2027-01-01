import {it,expect} from 'vitest';
import {InputTransitReserve} from './InputTransitReserve.js';
it('increases an unissued reserve from authenticated arrival age and caps it at eight ticks',()=>{const r=new InputTransitReserve();expect(r.target(6)).toBe(6);r.observe(6,100,{ok:true,result:'accepted',serverTick:109});expect(r.target(6)).toBe(8);r.observe(8,110,{ok:false,result:'too-old',serverTick:123});expect(r.target(6)).toBe(8);});
it('does not compound old concurrent acknowledgements or expand for future rejection',()=>{const r=new InputTransitReserve();r.target(6);for(let n=0;n<50;n++)r.observe(6,100,{ok:true,result:'accepted',serverTick:109});expect(r.target(6)).toBe(8);r.observe(8,200,{ok:false,result:'too-future',serverTick:190});expect(r.target(6)).toBe(8);});
it('ignores malformed or implausible metadata and clears on epoch reset',()=>{const r=new InputTransitReserve();for(const reply of [null,{}, {result:'accepted',serverTick:Infinity},{result:'accepted',serverTick:1000},{result:'invalid',serverTick:110}])r.observe(6,100,reply);expect(r.target(6)).toBe(6);r.observe(6,100,{ok:true,result:'accepted',serverTick:110});expect(r.target(6)).toBe(8);r.reset();expect(r.status()).toMatchObject({lead:6,observations:0});});


it('seeds the first live input from measured startup RTT within the existing bound',()=>{
 const r=new InputTransitReserve();r.prime(10);expect(r.target(6)).toBe(6);r.reset();r.prime(220);expect(r.target(6)).toBe(7);r.reset();r.prime(450);expect(r.target(6)).toBe(8);expect(r.status()).toMatchObject({observations:0,startupRttMs:450});r.reset();expect(r.target(6)).toBe(6);expect(r.status().startupRttMs).toBeUndefined();
});
it.each([NaN,Infinity,-1,2001])('ignores invalid startup RTT %s',ms=>{const r=new InputTransitReserve();r.prime(ms);expect(r.target(6)).toBe(6);expect(r.status().startupRttMs).toBeUndefined();});

it('accepts the captured Linux startup edge using the primed reserve without widening history',async()=>{
 const {TickInputHistory}=await import('@smash/engine');const history=new TickInputHistory('linux',['a'],12,8);
 const command=(tick:number)=>({version:2 as const,epoch:'linux',playerId:'a',tick,seq:tick,input:{playerId:'a',tick,seq:tick,held:4,pressed:4,released:0}});
 // Recorded first-press estimate 53, receipt server tick 72, startup RTT about 278 ms.
 const reserve=new InputTransitReserve();expect(history.accept('a',command(53+reserve.target(6)),72)).toBe('too-old');
 reserve.prime(278);expect(history.accept('a',command(53+reserve.target(6)),72)).toBe('accepted');
 expect(history.accept('a',command(81),72)).toBe('too-future');
});
