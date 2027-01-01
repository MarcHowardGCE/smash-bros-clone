import {it,expect,vi} from 'vitest';
import {GameClient} from './GameClient.js';
import {NegotiationInputs} from './NegotiationInputs.js';
import {InputManager} from '../input/InputManager.js';
function fixture(){
 const q=new NegotiationInputs(),manager=new InputManager(undefined,'a',null,{preserveShortTaps:true,onResetHeld:()=>q.clear()}),client=Object.create(GameClient.prototype) as any;let tick=100;
 const send=vi.fn(()=>true),prepare=vi.fn((input:any)=>({...input,tick:tick++,seq:tick+20}));
 const pilot={mode:'negotiating',canSample:()=>pilot.mode==='canonical',prepare,send,renderState:()=>({players:new Map(),matchPhase:'match',winnerId:null}),drainHits:()=>[],abortBufferedInput:vi.fn(()=>{pilot.mode='suspended';})};
 Object.assign(client,{myPlayerId:'a',paused:false,lastInputTime:null,inputAccumulator:0,canonicalInputWaiting:false,inputManager:manager,negotiationInputs:q,canonicalPilot:pilot,options:{onRenderState:vi.fn()}});
 return {q,manager,client,pilot,send,prepare};
}
for(const [code,bit]of [['ArrowRight',2],['Space',4],['KeyZ',16],['ShiftLeft',64]]as const)it('captures '+code+' while negotiating without issuing a command or expiring the tap',()=>{
 const f=fixture();try{window.dispatchEvent(new KeyboardEvent('keydown',{code}));f.client.renderTick(0);f.client.renderTick(17);window.dispatchEvent(new KeyboardEvent('keyup',{code}));f.client.renderTick(34);f.client.renderTick(500);expect(f.send).not.toHaveBeenCalled();expect(f.prepare).not.toHaveBeenCalled();f.pilot.mode='canonical';for(let n=0;n<12;n++)f.client.renderTick(517+n*17);const inputs=f.send.mock.calls.map(c=>(c as any)[0]);expect(inputs.filter(i=>i.pressed&bit)).toHaveLength(1);expect(inputs.filter(i=>i.released&bit)).toHaveLength(1);expect(inputs[0].tick).toBe(100);if(bit===2)expect(inputs[0].held&2).toBe(2);expect(f.q.size).toBe(0);}finally{f.manager.destroy();}
});
it('clears captured input on focus loss before activation',()=>{const f=fixture();try{window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));f.client.renderTick(0);expect(f.q.size).toBeGreaterThan(0);window.dispatchEvent(new Event('blur'));expect(f.q.size).toBe(0);f.pilot.mode='canonical';f.client.renderTick(17);expect((f.send.mock.calls[0]as any)[0]).toMatchObject({held:0,pressed:0,released:16});}finally{f.manager.destroy();}});
it('clears queued input while paused',()=>{const f=fixture();try{f.q.capture({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0});f.client.paused=true;f.pilot.mode='suspended';f.client.renderTick(0);expect(f.q.size).toBe(0);expect(f.send).not.toHaveBeenCalled();}finally{f.manager.destroy();}});
it('aborts on overflow instead of silently discarding an input and continuing',()=>{const f=fixture();try{for(let n=0;n<512;n++)f.q.capture({playerId:'a',tick:0,seq:0,held:2,pressed:0,released:0});window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));f.client.renderTick(0);expect(f.pilot.abortBufferedInput).toHaveBeenCalledOnce();expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBe(0);}finally{f.manager.destroy();}});


it('captures negotiation input while the server readiness pause is still set',()=>{
 const f=fixture();try{f.client.paused=true;window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));f.client.renderTick(0);window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));f.client.renderTick(17);expect(f.q.size).toBeGreaterThan(0);expect(f.send).not.toHaveBeenCalled();f.client.paused=false;f.pilot.mode='canonical';for(let n=0;n<6;n++)f.client.renderTick(34+n*17);const inputs=f.send.mock.calls.map(c=>(c as any)[0]);expect(inputs.filter(i=>i.pressed&2)).toHaveLength(1);expect(inputs.filter(i=>i.released&2)).toHaveLength(1);expect(f.q.size).toBe(0);}finally{f.manager.destroy();}
});


it.each(['negotiating','canonical'])('preserves a complete direction tap between polls during %s',mode=>{
 const f=fixture();try{f.pilot.mode=mode;window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));f.client.renderTick(0);f.pilot.mode='canonical';for(let n=1;n<8;n++)f.client.renderTick(n*17);const inputs=f.send.mock.calls.map(c=>(c as any)[0]);const edges=inputs.filter(i=>(i.pressed|i.released)&2);expect(edges).toHaveLength(2);expect(edges[0]).toMatchObject({held:2,pressed:2,released:0});expect(edges[1]).toMatchObject({held:0,pressed:0,released:2});expect(edges[1].tick).toBeGreaterThan(edges[0].tick);expect(f.q.size).toBe(0);}finally{f.manager.destroy();}
});
