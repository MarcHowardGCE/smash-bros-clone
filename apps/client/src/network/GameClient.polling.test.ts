import {it,expect,vi} from 'vitest';
import {GameClient} from './GameClient.js';
import {InputManager} from '../input/InputManager.js';
import {NegotiationInputs} from './NegotiationInputs.js';

function fixture(){
 vi.useFakeTimers({toFake:['setInterval','clearInterval','setTimeout','clearTimeout']});let now=0;
 vi.spyOn(performance,'now').mockImplementation(()=>now);
 vi.spyOn(globalThis,'requestAnimationFrame').mockReturnValue(100);
 vi.spyOn(globalThis,'cancelAnimationFrame').mockImplementation(()=>{});
 const client=Object.create(GameClient.prototype) as any,q=new NegotiationInputs();let tick=100;
 const manager=new InputManager(undefined,'a',null,{preserveShortTaps:true,onInputChanged:()=>client.wakeCanonicalInput(),onResetHeld:()=>q.clear()});
 const pilot={mode:'canonical',canSample:vi.fn(()=>true),prepare:vi.fn((s:any,_dispatch?: (input:any)=>void)=>({...s,tick:tick++,seq:tick+20})),renderState:()=>({players:new Map(),matchPhase:'match'}),drainHits:vi.fn(()=>[]),abortBufferedInput:vi.fn()};
 const send=vi.fn();Object.assign(client,{myPlayerId:'a',rafHandle:null,canonicalInputTimer:null,inputLoopGeneration:0,inputWakeQueued:false,paused:false,lastInputTime:null,inputAccumulator:0,canonicalInputWaiting:false,inputManager:manager,negotiationInputs:q,canonicalPilot:pilot,options:{onRenderState:vi.fn()},sendInput:send,predictor:null,attackPresentation:{onInput:vi.fn()},interpolationBuffer:{getInterpolatedState:()=>null}});
 return {client,manager,pilot,q,send,time:(v:number)=>{now=v;},close:()=>{client.stopRenderLoop();manager.destroy();vi.useRealTimers();vi.restoreAllMocks();}};
}

it('samples a fresh keyboard edge without an animation frame or fabricated render callback',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.time(5);window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();expect(f.send).toHaveBeenCalledOnce();expect(f.send.mock.calls[0][0]).toMatchObject({held:16,pressed:16,released:0});expect(f.client.options.onRenderState).not.toHaveBeenCalled();expect(f.pilot.drainHits).not.toHaveBeenCalled();}finally{f.close();}
});
it('polls held and gamepad inputs from the timer while rendering is stalled',()=>{
 const f=fixture();try{f.client.startRenderLoop();f.time(17);vi.advanceTimersByTime(17);f.time(34);vi.advanceTimersByTime(17);expect(f.send).toHaveBeenCalledTimes(2);f.client.renderTick(34);expect(f.send).toHaveBeenCalledTimes(2);expect(f.client.options.onRenderState).toHaveBeenCalledOnce();}finally{f.close();}
});
it('retains press and release while pacing blocks assignment, then assigns distinct commands',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.pilot.canSample.mockReturnValue(false);window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));await Promise.resolve();window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));await Promise.resolve();expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBe(2);f.pilot.canSample.mockReturnValue(true);f.client.inputTick(17);f.client.inputTick(34);expect(f.send.mock.calls.map(c=>c[0])).toEqual([expect.objectContaining({tick:100,held:2,pressed:2,released:0}),expect.objectContaining({tick:101,held:0,pressed:0,released:2})]);}finally{f.close();}
});
it('coalesces one-callback down/up while preserving a hold and subsequent release',async()=>{
 const f=fixture();try{f.client.startRenderLoop();window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));await Promise.resolve();f.client.inputTick(17);expect(f.send.mock.calls.map(c=>c[0])).toEqual([expect.objectContaining({held:64,pressed:64,released:0}),expect.objectContaining({held:0,pressed:0,released:64})]);}finally{f.close();}
});
it('owns one timer and cancels pending wake-ups when the loop stops',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.client.startRenderLoop();expect(vi.getTimerCount()).toBe(1);window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));f.client.stopRenderLoop();await Promise.resolve();vi.advanceTimersByTime(100);expect(f.send).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);}finally{f.close();}
});
it('does not sample a paused or suspended client from a pending event wake',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.client.paused=true;window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();expect(f.send).not.toHaveBeenCalled();f.client.paused=false;f.pilot.mode='suspended';window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyZ'}));await Promise.resolve();expect(f.send).not.toHaveBeenCalled();}finally{f.close();}
});
it('keeps the production legacy path on rAF without a new timer',async()=>{
 const f=fixture(),create=vi.fn();try{f.client.options.createCanonicalPresentation=create;f.client.canonicalPilot=undefined;f.client.startRenderLoop();expect(create).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();expect(f.send).not.toHaveBeenCalled();f.client.renderTick(0);expect(f.send).toHaveBeenCalledOnce();}finally{f.close();}
});

it('owns one canonical presentation subscription and invalidates real edges rather than idle samples',async()=>{
 const f=fixture(),request=vi.fn(),stop=vi.fn(),create=vi.fn(()=>({request,stop}));try{
  f.client.options.createCanonicalPresentation=create;f.client.startRenderLoop();f.client.startRenderLoop();expect(create).toHaveBeenCalledOnce();expect(requestAnimationFrame).not.toHaveBeenCalled();
  f.time(17);vi.advanceTimersByTime(17);expect(request).not.toHaveBeenCalled();
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();expect(request).toHaveBeenCalledOnce();expect(f.client.options.onRenderState).not.toHaveBeenCalled();
  (create.mock.calls[0] as any)[0]();expect(f.client.options.onRenderState).toHaveBeenCalledOnce();
  f.client.stopRenderLoop();f.client.stopRenderLoop();expect(stop).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
 }finally{f.close();}
});
it('invalidates an independent face-source release while the shared Attack bit remains held',()=>{
 const f=fixture(),request=vi.fn();try{f.client.canonicalPresentation={request,stop:vi.fn()};f.client.lastPresentationSources={face:true,stick:true};vi.spyOn(f.manager,'pollInput').mockReturnValue({playerId:'a',tick:0,seq:0,held:16,pressed:0,released:0,faceAttackHeld:false,rightStickHeld:true});f.client.inputTick(0);expect(request).toHaveBeenCalledOnce();f.client.inputTick(17);expect(request).toHaveBeenCalledOnce();}finally{f.close();}
});
it('does not enqueue a stale hold when the timer consumes an edge before its wake',async()=>{
 const f=fixture();try{
  f.client.startRenderLoop();window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));
  f.client.inputTick(0);f.pilot.canSample.mockReturnValue(false);await Promise.resolve();
  expect(f.send).toHaveBeenCalledOnce();expect(f.q.size).toBe(0);
  window.dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));await Promise.resolve();expect(f.q.size).toBe(1);
  f.pilot.canSample.mockReturnValue(true);f.client.inputTick(17);
  expect(f.send.mock.calls[1][0]).toMatchObject({held:0,pressed:0,released:64});f.client.inputTick(34);expect(f.send.mock.calls[2][0]).toMatchObject({held:0,pressed:0,released:0});
 }finally{f.close();}
});

it('hands a completed buffered tap to sampling immediately on activation without a fabricated frame',()=>{
 const f=fixture();try{f.client.startRenderLoop();
 f.q.capture({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0,faceAttackHeld:true,rightStickHeld:false});
 f.q.capture({playerId:'a',tick:0,seq:1,held:0,pressed:0,released:16,faceAttackHeld:false,rightStickHeld:false});
 f.client.inputAccumulator=100;f.time(50);f.client.flushCanonicalActivation();expect(f.send).toHaveBeenCalledOnce();expect(f.send.mock.calls[0][0]).toMatchObject({tick:100,pressed:16});expect(f.client.options.onRenderState).not.toHaveBeenCalled();
 f.time(67);f.client.inputTick(67);expect(f.send.mock.calls[1][0]).toMatchObject({tick:101,released:16});
 }finally{f.close();}
});
it('activation preserves pause and pacing barriers and does not issue idle commands',()=>{
 const f=fixture();try{f.client.startRenderLoop();f.client.flushCanonicalActivation();expect(f.send).not.toHaveBeenCalled();
 f.q.capture({playerId:'a',tick:0,seq:0,held:64,pressed:64,released:0});f.client.paused=true;f.client.flushCanonicalActivation();expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBe(1);
 f.client.paused=false;f.pilot.canSample.mockReturnValue(false);f.client.flushCanonicalActivation();expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBeGreaterThan(0);
 f.pilot.canSample.mockReturnValue(true);f.time(17);f.client.inputTick(17);expect(f.send.mock.calls[0][0]).toMatchObject({pressed:64});
 }finally{f.close();}
});

it('drains retained intent when an already-activated client starts its loop, only once',()=>{
 const f=fixture();try{f.q.capture({playerId:'a',tick:0,seq:0,held:2,pressed:2,released:0});
 f.client.flushCanonicalActivation();expect(f.send).not.toHaveBeenCalled();f.client.startRenderLoop();expect(f.send).toHaveBeenCalledOnce();expect(f.send.mock.calls[0][0]).toMatchObject({tick:100,pressed:2});
 f.client.startRenderLoop();expect(f.send).toHaveBeenCalledOnce();
 }finally{f.close();}
});

it('wakes a retained edge at its eligibility boundary before the next regular poll',async()=>{
 const f=fixture();try{(f.pilot as any).nextSampleDelay=()=>4;f.pilot.canSample.mockImplementation(()=>performance.now()>=5);f.client.startRenderLoop();f.time(1);vi.advanceTimersByTime(1);window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();expect(f.q.size).toBe(1);expect(f.send).not.toHaveBeenCalled();
 f.time(4);vi.advanceTimersByTime(3);expect(f.send).not.toHaveBeenCalled();f.time(5);vi.advanceTimersByTime(1);expect(f.send).toHaveBeenCalledOnce();expect(f.send.mock.calls[0][0]).toMatchObject({tick:100,pressed:16});expect(f.client.options.onRenderState).not.toHaveBeenCalled();
 }finally{f.close();}
});
it('coalesces a blocked tap and keeps its release in a distinct eligible slot',async()=>{
 const f=fixture();try{let eligible=5;(f.pilot as any).nextSampleDelay=()=>Math.max(0,eligible-performance.now());f.pilot.canSample.mockImplementation(()=>performance.now()>=eligible);f.pilot.prepare.mockImplementation((s:any)=>{eligible+=5;return {...s,tick:eligible===10?100:101,seq:eligible===10?120:121};});f.client.startRenderLoop();f.time(1);vi.advanceTimersByTime(1);window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));await Promise.resolve();expect(vi.getTimerCount()).toBe(2);
 f.time(5);vi.advanceTimersByTime(4);expect(f.send).toHaveBeenCalledOnce();f.time(10);vi.advanceTimersByTime(5);expect(f.send.mock.calls.map(c=>c[0])).toEqual([expect.objectContaining({tick:100,pressed:64,released:0}),expect.objectContaining({tick:101,pressed:0,released:64})]);
 }finally{f.close();}
});
it('rechecks pacing on an early wake and cancels queued work on stop',async()=>{
 const f=fixture();try{(f.pilot as any).nextSampleDelay=()=>2;f.pilot.canSample.mockReturnValue(false);f.client.startRenderLoop();window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();f.time(2);vi.advanceTimersByTime(2);expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBe(1);expect(vi.getTimerCount()).toBe(2);f.client.stopRenderLoop();expect(vi.getTimerCount()).toBe(0);f.pilot.canSample.mockReturnValue(true);f.time(20);vi.advanceTimersByTime(20);expect(f.send).not.toHaveBeenCalled();
 }finally{f.close();}
});
it('never issues a scheduled edge after a pause',async()=>{
 const f=fixture();try{(f.pilot as any).nextSampleDelay=()=>3;f.pilot.canSample.mockReturnValue(false);f.client.startRenderLoop();window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();f.client.paused=true;f.pilot.canSample.mockReturnValue(true);f.time(3);vi.advanceTimersByTime(3);expect(f.send).not.toHaveBeenCalled();f.time(17);vi.advanceTimersByTime(14);expect(f.q.size).toBe(0);
 }finally{f.close();}
});


it('samples a retained eligible edge before the current frame snapshot without requesting another draw',async()=>{
 const f=fixture(),request=vi.fn(),order:string[]=[];try{
  f.client.startRenderLoop();f.client.canonicalPresentation={request,stop:vi.fn()};f.pilot.canSample.mockReturnValue(false);
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();expect(f.send).not.toHaveBeenCalled();
  f.pilot.canSample.mockReturnValue(true);f.time(5);f.send.mockImplementation(()=>order.push('input'));
  f.client.options.onRenderState.mockImplementation(()=>order.push('snapshot'));f.client.renderTick(5);
  expect(order).toEqual(['input','snapshot']);expect(f.send.mock.calls[0][0]).toMatchObject({tick:100,pressed:16});expect(request).not.toHaveBeenCalled();
  f.client.renderTick(5);expect(f.send).toHaveBeenCalledOnce();expect(f.client.canonicalFrameSampling).toBe(false);
 }finally{f.close();}
});
it('a frame keeps pacing barriers and queued releases in distinct slots',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.pilot.canSample.mockReturnValue(false);
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));await Promise.resolve();
  f.time(5);f.client.renderTick(5);expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBe(1);
  f.pilot.canSample.mockReturnValue(true);f.client.renderTick(5);expect(f.send).toHaveBeenCalledOnce();
  f.time(6);f.client.renderTick(6);expect(f.send.mock.calls.map(c=>c[0])).toEqual([expect.objectContaining({tick:100,pressed:64,released:0}),expect.objectContaining({tick:101,pressed:0,released:64})]);
 }finally{f.close();}
});
it('does not sample queued input from a paused or suspended frame',()=>{
 const f=fixture();try{f.client.startRenderLoop();f.q.capture({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0});
  f.client.paused=true;f.client.renderTick(5);expect(f.send).not.toHaveBeenCalled();
  f.client.paused=false;f.pilot.mode='suspended';f.client.renderTick(6);expect(f.send).not.toHaveBeenCalled();
 }finally{f.close();}
});


it('sends exactly once before canonical prediction work finishes',()=>{
 const f=fixture(),order:string[]=[];try{f.send.mockImplementation(()=>order.push('wire'));f.pilot.prepare.mockImplementation((s:any,dispatch?:any)=>{const input={...s,tick:100,seq:120};dispatch(input);order.push('prediction');return input;});f.client.inputTick(0);expect(order).toEqual(['wire','prediction']);expect(f.send).toHaveBeenCalledOnce();expect(f.send.mock.calls[0][0]).toMatchObject({tick:100,seq:120});}finally{f.close();}
});
it('does not resend an issued command if prediction suspends the pilot',()=>{
 const f=fixture();try{f.pilot.prepare.mockImplementation((s:any,dispatch?:any)=>{const input={...s,tick:100,seq:120};dispatch(input);f.pilot.mode='suspended';return input;});f.client.inputTick(0);expect(f.send).toHaveBeenCalledOnce();}finally{f.close();}
});


it('retries retained input after deferred prediction completes without waiting for a timer',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.pilot.canSample.mockReturnValue(false);
 window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));await Promise.resolve();
 expect(f.q.size).toBe(1);expect(f.send).not.toHaveBeenCalled();expect(f.manager.hasPendingKeyboardInput()).toBe(false);
 f.pilot.canSample.mockReturnValue(true);f.client.noteCanonicalPrepared({held:0,pressed:0,released:0});await Promise.resolve();
 expect(f.send).toHaveBeenCalledOnce();expect(f.send.mock.calls[0][0]).toMatchObject({tick:100,pressed:64});expect(f.q.size).toBe(0);
 }finally{f.close();}
});
it.each(['paused','suspended','stopped'])('completion wake respects %s barrier',async barrier=>{
 const f=fixture();try{f.client.startRenderLoop();f.pilot.canSample.mockReturnValue(false);window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));await Promise.resolve();
 f.pilot.canSample.mockReturnValue(true);if(barrier==='paused')f.client.paused=true;if(barrier==='suspended')f.pilot.mode='suspended';if(barrier==='stopped')f.client.stopRenderLoop();
 f.client.noteCanonicalPrepared({held:0,pressed:0,released:0});await Promise.resolve();expect(f.send).not.toHaveBeenCalled();
 }finally{f.close();}
});


it('forwards pending intent before pacing for live and already-captured keyboard edges',async()=>{
 const f=fixture();try{f.client.startRenderLoop();f.pilot.canSample.mockReturnValue(false);window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));await Promise.resolve();expect(f.pilot.canSample).toHaveBeenLastCalledWith(expect.any(Number),true);expect(f.q.size).toBe(1);expect(f.manager.hasPendingKeyboardInput()).toBe(false);
 f.pilot.canSample.mockClear();f.client.inputTick(17,true);expect(f.pilot.canSample).toHaveBeenCalledWith(17,true);
 }finally{f.close();}
});


it('does not poll or consume queued input while synchronously drawing an authority contact',()=>{
 const f=fixture();try{f.client.startRenderLoop();f.q.capture({playerId:'a',tick:0,seq:0,held:64,pressed:64,released:0});f.pilot.canSample.mockClear();const contact=vi.fn(()=>f.client.renderTick());f.client.canonicalPresentation={request:vi.fn(),requestContact:contact,stop:vi.fn()};f.client.requestCanonicalPresentation(true,true);
 expect(contact).toHaveBeenCalledWith(true);expect(f.pilot.canSample).not.toHaveBeenCalled();expect(f.send).not.toHaveBeenCalled();expect(f.q.size).toBe(1);expect(f.client.canonicalContactDrawing).toBeFalsy();
 }finally{f.close();}
});


it('requests the fresh-input draw path only for prepared edges',()=>{
 const f=fixture(),request=vi.fn(),requestInput=vi.fn();try{f.client.canonicalPresentation={request,requestInput,stop:vi.fn()};f.client.noteCanonicalPrepared({held:16,pressed:16,released:0});expect(requestInput).toHaveBeenCalledOnce();expect(request).not.toHaveBeenCalled();f.client.noteCanonicalPrepared({held:16,pressed:0,released:0});expect(requestInput).toHaveBeenCalledOnce();}finally{f.close();}
});

it('samples quiet hitlag boundaries before the next regular poll and keeps real terminal edges distinct',async()=>{
 const f=fixture();try{let remaining=5,eligible=0,seq=120,tick=100;const entries:number[]=[];
 (f.pilot as any).hasFrozenLocalInput=()=>remaining>0;
 (f.pilot as any).nextSampleDelay=()=>Math.max(0,eligible-performance.now());
 f.pilot.canSample.mockImplementation(()=>performance.now()>=eligible);
 f.pilot.prepare.mockImplementation((s:any)=>{const input={...s,tick:tick++,seq:seq++};eligible+=5;entries.push(remaining);remaining--;
  if(remaining===3||(input.released&64))window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));
  else if(input.pressed&64)window.dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));
  return input;
 });
 f.client.startRenderLoop();f.client.inputTick(0);await Promise.resolve();
 expect(f.send).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(2);
 for(let time=1;time<=20;time++){f.time(time);await vi.advanceTimersByTimeAsync(1);}
 const issued=f.send.mock.calls.map(c=>c[0]);expect(issued.slice(0,5).map(x=>[x.tick,x.seq])).toEqual([[100,120],[101,121],[102,122],[103,123],[104,124]]);
 expect(issued.slice(2,5).map(x=>[x.pressed&64,x.released&64])).toEqual([[64,0],[0,64],[64,0]]);
 expect(entries.slice(2,5)).toEqual([3,2,1]);expect(f.pilot.canSample).toHaveBeenCalledWith(5,false);
 expect(f.client.options.onRenderState).not.toHaveBeenCalled();
 }finally{f.close();}
});
it.each(['paused','suspended','stopped','thawed'])('quiet hitlag wake respects %s and does not consume input',async barrier=>{
 const f=fixture();try{let frozen=true;(f.pilot as any).hasFrozenLocalInput=()=>frozen;(f.pilot as any).nextSampleDelay=()=>3;f.pilot.canSample.mockReturnValue(false);
 f.client.startRenderLoop();f.client.inputTick(0);expect(vi.getTimerCount()).toBe(2);
 if(barrier==='paused')f.client.paused=true;if(barrier==='suspended')f.pilot.mode='suspended';if(barrier==='stopped')f.client.stopRenderLoop();if(barrier==='thawed')frozen=false;
 f.pilot.canSample.mockReturnValue(true);f.time(3);await vi.advanceTimersByTimeAsync(3);expect(f.send).not.toHaveBeenCalled();expect(f.manager.hasPendingKeyboardInput()).toBe(false);
 }finally{f.close();}
});
