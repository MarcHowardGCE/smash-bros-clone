import {NegotiationInputs} from './NegotiationInputs.js';
import {SettledSnapshotCache} from './SettledSnapshotCache.js';
import{it,expect,vi}from'vitest';
import{decode,encode}from'@msgpack/msgpack';
import{encodeCheckpoint,encodeCheckpointGraph}from'@smash/engine';
import{GameEngine}from'@smash/engine/simulation';
import{CanonicalClientPilot}from'./CanonicalClientPilot.js';
function fixture(delayHello=false,diagnostics=false,delayProbe=false,delayReceipt=false){
 const handlers=new Map<string,Function>(),sent:{event:string;data:any;ack?:Function}[]=[],calibrations:{data:any;ack?:Function}[]=[];let seq=0,latestServerTick=0,freshProbe=true,hello:Function|undefined;
 const socket={on:(event:string,fn:Function)=>handlers.set(event,fn),timeout:()=>socket,emit:(event:string,data:any,ack?:Function)=>{
  if(event==='canonical:probe'){const original=ack;ack=(error:unknown,reply:any)=>{if(reply?.ok&&Number.isSafeInteger(reply.serverTick))latestServerTick=reply.serverTick;original?.(error,reply);};}
  if(event==='canonical:input'&&pilot.mode==='negotiating'){calibrations.push({data,ack});if(!delayReceipt)ack?.(null,{ok:true,result:'duplicate',serverTick:latestServerTick});return;}
  sent.push({event,data,ack});if(event==='canonical:hello'){if(delayHello){hello=ack;return;}ack?.(null,{ok:true,offer:{version:2,epoch:'one',generation:0,playerId:'a',tickRate:60,startTick:1,nextSeq:seq}});}else if(event==='canonical:ready'){freshProbe=true;ack?.(null,{ok:true,ready:true});}else if(event==='canonical:probe'&&!delayProbe){const first=freshProbe;freshProbe=false;ack?.(null,first?{ok:true,...data,serverTick:0,serverProcessingMs:0}:{ok:false});}
 }};
 const hooks={diagnostics,playerId:()=> 'a',nextSeq:()=>seq,setSeq:(n:number)=>{seq=Math.max(seq,n);},adopt:vi.fn(),settled:vi.fn(),clearSettled:vi.fn(),reset:vi.fn()};
 const pilot=new CanonicalClientPilot(socket as any,hooks),wire=encodeCheckpoint(new GameEngine({playerIds:['a','b']}).createCheckpoint());
 return {pilot,handlers,sent,calibrations,hooks,wire,hello:()=>hello};
}
it('validates checkpoint, atomically prefills neutral ticks and routes acknowledged binary input',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 expect(f.hooks.adopt).toHaveBeenCalledOnce();const ready=f.sent.find(s=>s.event==='canonical:ready')!;
 const initial=decode(ready.data.initialCommands)as any[];expect(initial.map(c=>c.tick)).toEqual([1,2,3,4]);
 const sample={playerId:'a',tick:99,seq:99,held:16,pressed:16,released:0};const input=f.pilot.prepare(sample)!;expect(input).toMatchObject({tick:5,seq:4});expect(f.pilot.send(input)).toBe(true);
 expect(decode(f.sent.find(s=>s.event==='canonical:input')!.data)).toMatchObject({version:2,epoch:'one',input:{tick:5,seq:4,pressed:16}});
});
it('rejects malformed checkpoints without readiness or adoption',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:'{}'});await vi.waitFor(()=>expect(f.pilot.mode).toBe('suspended'));expect(f.hooks.adopt).not.toHaveBeenCalled();expect(f.sent).toHaveLength(0);
});
it('ignores a delayed hello acknowledgement after epoch suspension',async()=>{
 const f=fixture(true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.hello()).toBeDefined());f.handlers.get('canonical:epoch')!({generation:1,paused:true});f.hello()!(null,{ok:true});await Promise.resolve();expect(f.pilot.mode).toBe('suspended');expect(f.sent.some(s=>s.event==='canonical:ready')).toBe(false);
});
it('drops canonical mode on fallback and preserves the sampled legacy input',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));f.handlers.get('canonical:fallback')!({mode:'legacy'});expect(f.pilot.mode).toBe('legacy');expect(f.hooks.reset).toHaveBeenCalledOnce();const sample={playerId:'a',tick:20,seq:20,held:0,pressed:0,released:0};expect(f.pilot.prepare(sample)).toBe(sample);expect(f.pilot.send(sample)).toBe(false);
});

it('replays relayed peer commands and rejects stale authority revisions',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const input={playerId:'b',tick:1,seq:0,held:0,pressed:0,released:0};f.handlers.get('canonical:command')!(encode({version:2,epoch:'one',playerId:'b',tick:1,seq:0,input}));expect(f.pilot.shadowStatus().commands).toBe(1);f.pilot.renderState();expect(f.pilot.shadowStatus().inputReplays).toBeGreaterThan(0);
 const engine=new GameEngine({playerIds:['a','b']}),anchor={epoch:'one',simulation:engine.createCheckpoint(),held:new Map()};const packet=(revision:number,epoch='one')=>encode({version:2,epoch,revision,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)});
 f.handlers.get('canonical:authority')!(packet(2));expect(f.pilot.shadowStatus().authorities).toBe(1);f.handlers.get('canonical:authority')!(packet(1));f.handlers.get('canonical:authority')!(packet(3,'old'));expect(f.pilot.shadowStatus().authorities).toBe(1);
});

it('renders the predicted timeline, masks tentative stocks/results, freezes on pause and drains only settled effects',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const initial=f.pilot.renderState()!;expect(initial.players.size).toBe(2);
 f.pilot.prepare({playerId:'a',tick:0,seq:0,held:2,pressed:2,released:0});
 const rendered=f.pilot.renderState()!;rendered.players.get('a')!.stocks=99;
 expect(f.pilot.renderState()!.players.get('a')!.stocks).not.toBe(99);
 const hit={attackerId:'a',defenderId:'b',moveId:'jab1',damage:3,knockbackMagnitude:20,worldX:10,worldY:30};
 const bytes=encode({version:2,epoch:'one',tick:5,hits:[hit],kos:[]});
 expect(f.pilot.drainHits()).toEqual([]);f.handlers.get('canonical:events')!(bytes);f.handlers.get('canonical:events')!(bytes);expect(f.pilot.drainHits()).toEqual([{...hit,presentation:{tick:5,ageTicks:0,contactVisuals:true}}]);expect(f.pilot.drainHits()).toEqual([]);
 const frozen=f.pilot.renderState();f.handlers.get('game:paused')!();expect(f.pilot.renderState()).toEqual(frozen);
 f.handlers.get('canonical:fallback')!();expect(f.pilot.renderState()).toBeNull();expect(f.pilot.drainHits()).toEqual([]);
});

it('waits for server time without consuming command numbering and catches up unissued slots after a stall',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const clock=(f.pilot as any).clock;clock.advanceTo(7);
 clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});
 expect(f.pilot.canSample(0)).toBe(false);expect(f.pilot.canSample(0)).toBe(false);
 expect(f.pilot.canSample(100)).toBe(true);
 expect(f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0})).toMatchObject({tick:12,seq:11,pressed:16});
 clock.observe({epoch:'one',generation:0,clientSentMs:1000,clientReceivedMs:1000,serverTick:100,serverProcessingMs:0});
 expect(f.pilot.canSample(1000)).toBe(false);
 const authority=new GameEngine({playerIds:['a','b']});for(let n=0;n<100;n++)authority.tickGame(new Map());
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph({epoch:'one',simulation:authority.createCheckpoint(),held:new Map()})}));
 expect(f.pilot.canSample(1000)).toBe(true);
 const resumed=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:0,pressed:0,released:16})!;
 expect(resumed).toMatchObject({tick:106,seq:105,released:16});expect(f.pilot.shadowStatus().unissuedSlots).toBe(98);
});
it('recovers a blocked replay at authority instead of repeatedly requesting the same oversized replay',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const model=(f.pilot as any).model;for(let tick=5;tick<=70;tick++)model.advance();
 const input={playerId:'b',tick:5,seq:4,held:0,pressed:0,released:0};
 f.handlers.get('canonical:command')!(encode({version:2,epoch:'one',playerId:'b',tick:5,seq:4,input}));
 f.pilot.renderState();expect(f.pilot.shadowStatus().needsResync).toBe(true);
 const anchor={epoch:'one',simulation:new GameEngine({playerIds:['a','b']}).createCheckpoint(),held:new Map()};
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)}));
 expect(f.pilot.shadowStatus()).toMatchObject({needsResync:false,hardRecoveries:1,tick:0,resyncs:1});
 f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0});
 expect(f.pilot.shadowStatus().resyncs).toBe(1);expect(f.pilot.shadowStatus().tick).toBe(5);
});

it('leaves a real keyboard tap unpolled during a pacing wait and sends it once on resume',async()=>{
 const {GameClient}=await import('./GameClient.js');const {InputManager}=await import('../input/InputManager.js');
 const manager=new InputManager({KeyZ:16},'a');const poll=vi.spyOn(manager,'pollInput');
 let allowed=false;const prepared=vi.fn((input:any)=>({...input,tick:5,seq:4})),sent=vi.fn((_input:unknown)=>true);
 const client=Object.create(GameClient.prototype) as any;
 Object.assign(client,{negotiationInputs:new NegotiationInputs(),myPlayerId:'a',paused:false,lastInputTime:null,inputAccumulator:0,inputManager:manager,
   canonicalPilot:{mode:'canonical',canSample:()=>allowed,prepare:prepared,send:sent,renderState:()=>({players:new Map(),matchPhase:'match',winnerId:null}),drainHits:()=>[]},
   options:{onRenderState:vi.fn()},attackPresentation:{onInput:vi.fn()},predictor:{onInput:vi.fn()}});
 try{
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));client.renderTick(0);
  expect(poll).not.toHaveBeenCalled();window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyZ'}));
  allowed=true;client.renderTick(17);
  expect(prepared).toHaveBeenCalledOnce();expect(sent).toHaveBeenCalledOnce();
  expect(sent.mock.calls[0]![0]).toMatchObject({pressed:16,released:16,tick:5,seq:4});
  expect(client.predictor.onInput).not.toHaveBeenCalled();
 }finally{manager.destroy();}
});
it('coalesces peer packets into a single replay before presenting the frame',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const model=(f.pilot as any).model,reconcile=vi.spyOn(model,'reconcileInputs');
 for(const tick of [1,2]){const input={playerId:'b',tick,seq:tick-1,held:0,pressed:0,released:0};f.handlers.get('canonical:command')!(encode({version:2,epoch:'one',playerId:'b',tick,seq:tick-1,input}));}
 expect(reconcile).not.toHaveBeenCalled();f.pilot.renderState();expect(reconcile).toHaveBeenCalledOnce();
 expect(f.pilot.shadowStatus().inputReplays).toBe(4);
});

it('keeps the frame loop alive when control probes reach their outstanding limit',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 (f.pilot as any).lastProbeAt=-Infinity;(f.pilot as any).probes={request:()=>{throw Error('Too many pending probes');}};
 expect(()=>f.pilot.canSample(performance.now())).not.toThrow();expect(f.pilot.mode).toBe('canonical');
});

it('marks predicted presentation so delayed confirmation cannot restart a finished paired pose',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const hit={attackerId:'a',defenderId:'b',moveId:'UP_THROW',damage:3,knockbackMagnitude:20,worldX:10,worldY:30};
 f.handlers.get('canonical:events')!(encode({version:2,epoch:'one',tick:1,hits:[hit],kos:[]}));
 const frame=f.pilot.renderState()!;expect(frame.players.get('b')!.poseTimelineTick).toBe(4);
 expect(frame.players.get('b')!.pairedPose).toBeUndefined();expect(f.pilot.drainHits()).toEqual([{...hit,presentation:{tick:1,ageTicks:3,contactVisuals:true}}]);
 expect(f.pilot.drainHits()).toEqual([]);
 f.handlers.get('canonical:fallback')!();expect(f.pilot.renderState()).toBeNull();
});

it('marks the reversible pose timeline while keeping a late confirmed throw effect once-only',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const before=f.pilot.renderState()!;expect(before.players.get('b')!.poseTimelineTick).toBe(4);
 const hit={attackerId:'a',defenderId:'b',moveId:'UP_THROW',damage:8,knockbackMagnitude:7,worldX:640,worldY:472};
 const packet=encode({version:2,epoch:'one',tick:1,hits:[hit],kos:[]});f.handlers.get('canonical:events')!(packet);f.handlers.get('canonical:events')!(packet);
 const after=f.pilot.renderState()!;expect(after.players.get('b')!.pairedPose).toBeUndefined();expect(after.players.get('b')!.state).toBe(before.players.get('b')!.state);
 expect(f.pilot.drainHits()).toEqual([{...hit,presentation:{tick:1,ageTicks:3,contactVisuals:true}}]);expect(f.pilot.drainHits()).toEqual([]);
});


it('maintains six ticks of transit reserve before polling a directional edge',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const clock=(f.pilot as any).clock;
 clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:4,serverProcessingMs:0});
 // next tick 5 is ahead of the server, but has only one tick of reserve.
 expect(f.pilot.canSample(0)).toBe(true);
 const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:1,pressed:1,released:0})!;
 expect(input).toMatchObject({tick:10,seq:9,held:1,pressed:1});
 expect(f.pilot.shadowStatus().unissuedSlots).toBe(5);
 expect(f.pilot.canSample(0)).toBe(false);
});

for(const event of ['canonical:epoch','game:paused','disconnect','canonical:fallback','canonical:checkpoint'])it(event+' cancels pending too-future retries in the pilot',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 vi.useFakeTimers();try{
  const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:1,pressed:1,released:0})!;f.pilot.send(input);
  const first=f.sent.find(s=>s.event==='canonical:input')!;first.ack!(null,{ok:false,result:'too-future'});
  f.handlers.get(event)!(event==='canonical:checkpoint'?{checkpoint:'invalid'}:{});
  vi.advanceTimersByTime(100);expect(f.sent.filter(s=>s.event==='canonical:input')).toHaveLength(1);
  expect(f.pilot.shadowStatus().commandRetry.pending).toBe(0);
 }finally{f.pilot.reset();vi.useRealTimers();}
});

for(const diagnostics of [false,true])it('validates authority with diagnostic comparison '+diagnostics,async()=>{
 const f=fixture(false,diagnostics);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const model=(f.pilot as any).model,capture=vi.spyOn(model,'checkpointAt');
 const anchor={epoch:'one',simulation:new GameEngine({playerIds:['a','b']}).createCheckpoint(),held:new Map()};
 const packet=encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)});
 f.handlers.get('canonical:authority')!(packet);expect(f.pilot.shadowStatus().authorities).toBe(1);
 expect(capture).toHaveBeenCalledTimes(diagnostics?1:0);
 expect(f.pilot.shadowStatus().predictedMatches).toBe(diagnostics?1:0);
 f.handlers.get('canonical:authority')!(packet);expect(f.pilot.shadowStatus().authorities).toBe(1);
 const wrong={...anchor,epoch:'wrong'};
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:2,outputPolicy:'per-tick',graph:encodeCheckpointGraph(wrong)}));
 expect(f.pilot.shadowStatus().authorities).toBe(1);f.pilot.reset();
});
it('observational authority profiling cannot turn accepted authority into a resync',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const profile=vi.fn((_phases:Record<string,number>)=>{throw Error('diagnostic consumer');});(f.pilot as any).hooks.profileAuthority=profile;
 const anchor={epoch:'one',simulation:new GameEngine({playerIds:['a','b']}).createCheckpoint(),held:new Map()};
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)}));
 expect(profile).toHaveBeenCalledOnce();expect(profile.mock.calls[0]?.[0]).toHaveProperty('reconcileMs');
 expect(f.pilot.shadowStatus()).toMatchObject({authorities:1,resyncs:0});f.pilot.reset();
});


it('publishes only validated settled authority and preserves final results through closed disposal',async()=>{
 const f=fixture(),cache=new SettledSnapshotCache();f.hooks.settled.mockImplementation(s=>cache.publish(s));f.hooks.clearSettled.mockImplementation(p=>cache.clear(p));
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const predicted=(f.pilot as any).model;const cp=predicted.checkpoint();cp.simulation.data.state.players.a.percent=99;predicted.engine.restoreCheckpoint(cp.simulation);
 expect(f.pilot.renderState()!.players.get('a')!.percent).toBe(99);expect(cache.read()!.players.a!.percent).toBe(0);
 const engine=new GameEngine({playerIds:['a','b']});engine.forfeitPlayer('b');
 const anchor={epoch:'one',simulation:engine.createCheckpoint(),held:new Map()};
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)}));
 expect(cache.read()).toMatchObject({matchPhase:'result',winnerId:'a'});expect(cache.read()!.players.b!.stocks).toBe(0);
 const count=f.hooks.settled.mock.calls.length;f.handlers.get('canonical:authority')!(encode({version:2,epoch:'wrong',revision:2,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)}));expect(f.hooks.settled.mock.calls).toHaveLength(count);
 f.handlers.get('canonical:fallback')!({reason:'closed'});expect(cache.read()!.matchPhase).toBe('result');f.pilot.reset(true);expect(cache.read()!.winnerId).toBe('a');f.pilot.reset();expect(cache.read()).toBeNull();
});

it('caches settled stock loss and Star/Screen KO metadata without hit replay',async()=>{
 const f=fixture(),cache=new SettledSnapshotCache();f.hooks.settled.mockImplementation(s=>cache.publish(s));
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 for(const [index,kind] of (['star','screen'] as const).entries()){
  const engine=new GameEngine({playerIds:['a','b']}),cp=engine.createCheckpoint();
  Object.assign(cp.data.state.players.b!,{stocks:2-index,isKnockedOut:true,respawnTimer:120,koVisual:{id:index+1,kind,x:640,y:-200,facing:1}});engine.restoreCheckpoint(cp);
  f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:index+1,outputPolicy:'per-tick',graph:encodeCheckpointGraph({epoch:'one',simulation:engine.createCheckpoint(),held:new Map()})}));
  expect(cache.read()!.players.b!.stocks).toBe(2-index);expect(cache.read()!.players.b!.koVisual?.kind).toBe(kind);expect(cache.read()!.matchPhase).toBe('match');expect(cache.read()!.hitEvents).toEqual([]);expect(f.pilot.drainHits()).toEqual([]);
 }
 f.pilot.reset();
});

it('cancels impact presentation on pause, fallback and checkpoint adoption',async()=>{
 const f=fixture();(f.hooks as any).predictedImpacts=true;(f.hooks as any).clearImpacts=vi.fn();
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const clear=(f.hooks as any).clearImpacts;clear.mockClear();f.handlers.get('game:paused')!();expect(clear).toHaveBeenCalledOnce();expect(f.pilot.impactState()).toEqual([]);
 f.handlers.get('canonical:fallback')!({reason:'closed'});expect(clear).toHaveBeenCalledTimes(2);expect(f.pilot.impactState()).toEqual([]);
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));expect(clear).toHaveBeenCalledTimes(3);
});

it('dispatches confirmation once while suppressing an impact already projected by the visual timeline',async()=>{
 const f=fixture();(f.hooks as any).predictedImpacts=true;f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:20,worldX:10,worldY:20};
 const packet=encode({version:2,epoch:'one',tick:1,hits:[hit]});f.handlers.get('canonical:events')!(packet);f.pilot.renderState();expect(f.pilot.impactState()).toHaveLength(1);
 expect(f.pilot.drainHits()).toMatchObject([{damage:3,presentation:{tick:1,contactVisuals:false}}]);expect(f.pilot.drainHits()).toEqual([]);
 f.handlers.get('canonical:events')!(packet);expect(f.pilot.drainHits()).toEqual([]);
});

it('samples a pending Attack without an artificial wait when an asymmetric probe midpoint retreats',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const clock=(f.pilot as any).clock;
 clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:600,clientReceivedMs:1000,serverTick:10,serverProcessingMs:0});clock.advanceTo(46);
 clock.observe({epoch:'one',generation:0,clientSentMs:1000,clientReceivedMs:1300,serverTick:24,serverProcessingMs:0});
 expect(f.pilot.canSample(1300)).toBe(true);expect(clock.nextTick).toBe(46);
 const attack=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0});expect(attack).toMatchObject({tick:46,seq:45,pressed:16});expect((f.pilot as any).model.tick).toBe(46);expect(f.pilot.renderState()!.players.get('a')!.state).toBe('ATTACK');
});

it('uses receipt age only for future slots and resets the reserve on pause',async()=>{
 const f=fixture();(f.pilot as any).hooks.receiptClock=false; /* Isolate reserve behavior on this synthetic timestamp timeline. */
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const clock=(f.pilot as any).clock;clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});expect(f.pilot.canSample(0)).toBe(true);
 const first=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0})!;f.pilot.send(first);const sent=f.sent.find(s=>s.event==='canonical:input')!;
 sent.ack!(null,{ok:true,result:'accepted',serverTick:first.tick+9});expect(f.pilot.shadowStatus().inputTransit.lead).toBe(8);
 expect(f.pilot.canSample(0)).toBe(true);expect(f.pilot.prepare({playerId:'a',tick:0,seq:0,held:0,pressed:0,released:16})).toMatchObject({tick:7,released:16});expect((decode(sent.data)as any).tick).toBe(first.tick);
 f.handlers.get('game:paused')!();expect(f.pilot.shadowStatus().inputTransit.lead).toBe(6);
});

it('does not learn a transit reserve from delayed retries',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const clock=(f.pilot as any).clock;clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});f.pilot.canSample(0);
 const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0})!;f.pilot.send(input);
 await vi.waitFor(()=>expect(f.sent.filter(s=>s.event==='canonical:input')).toHaveLength(2));
 const retry=f.sent.filter(s=>s.event==='canonical:input')[1]!;retry.ack!(null,{ok:true,result:'accepted',serverTick:input.tick+12});
 expect(f.pilot.shadowStatus().inputTransit).toMatchObject({lead:6,observations:0});expect(f.pilot.shadowStatus().receiptClockSamples).toBe(0);f.handlers.get('game:paused')!();
});

it('keeps confirmed audio events but suppresses expired local contact visuals at the hitlag boundary',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const model=(f.pilot as any).model,head=model.tick,tick=head-2;
 const hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:20,worldX:10,worldY:30};
 vi.spyOn(model,'contactHitlagAt').mockReturnValue([2,5]);
 f.handlers.get('canonical:events')!(encode({version:2,epoch:'one',tick,hits:[hit]}));
 f.pilot.renderState();expect(f.pilot.impactState()).toEqual([]);
 expect(f.pilot.drainHits()).toEqual([{...hit,presentation:{tick,ageTicks:2,contactVisuals:false}}]);expect(f.pilot.drainHits()).toEqual([]);
});
it('does not infer expired feedback for zero or unavailable hitlag and keeps fresh local feedback',async()=>{
 for(const timing of [[3,5],[0,0],undefined]){const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const model=(f.pilot as any).model,tick=model.tick-2,hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:20,worldX:10,worldY:30};vi.spyOn(model,'contactHitlagAt').mockReturnValue(timing);
 f.handlers.get('canonical:events')!(encode({version:2,epoch:'one',tick,hits:[hit]}));expect(f.pilot.drainHits()[0]?.presentation?.contactVisuals).toBe(true);}
});
it('clears correction offsets when recovery aborts to the live interaction timeline',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const pilot=f.pilot as any,live=pilot.model.snapshot().players,before=structuredClone(live),now=performance.now();before.b.x+=20;
 pilot.remotePresentation.project(before,pilot.model.tick-1,'a',()=>undefined,now);
 const shifted=structuredClone(live);pilot.remotePresentation.project(shifted,pilot.model.tick,'a',()=>live,now);expect(shifted.b.x).toBeCloseTo(live.b.x+20);
 const clear=vi.spyOn(pilot.remotePresentation,'clear');
 vi.spyOn(pilot.remoteRecovery,'project').mockImplementation((snapshot:any)=>{pilot.remoteRecovery.metrics.aborts++;return snapshot.tick;});
 const rendered=f.pilot.renderState();expect(clear).toHaveBeenCalledOnce();expect(rendered?.players.get('b')?.x).toBe(live.b.x);
});

it('samples a buffered tap on the first allowed render after pacing even below one fixed step',async()=>{
 const {GameClient}=await import('./GameClient.js');const {InputManager}=await import('../input/InputManager.js');
 const manager=new InputManager({KeyZ:16},'a'),poll=vi.spyOn(manager,'pollInput');let allowed=false;
 const prepared=vi.fn((input:any)=>({...input,tick:5,seq:4})),sent=vi.fn(()=>true),client=Object.create(GameClient.prototype) as any;
 Object.assign(client,{negotiationInputs:new NegotiationInputs(),myPlayerId:'a',paused:false,lastInputTime:null,inputAccumulator:0,inputManager:manager,canonicalPilot:{mode:'canonical',canSample:()=>allowed,prepare:prepared,send:sent,renderState:()=>({players:new Map(),matchPhase:'match',winnerId:null}),drainHits:()=>[]},options:{onRenderState:vi.fn()}});
 try{window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ'}));client.renderTick(0);client.renderTick(8);expect(poll).not.toHaveBeenCalled();window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyZ'}));allowed=true;client.renderTick(16);
 expect(prepared).toHaveBeenCalledOnce();expect(sent).toHaveBeenCalledOnce();expect(prepared.mock.calls[0]![0]).toMatchObject({pressed:16,released:16});client.renderTick(24);expect(sent).toHaveBeenCalledOnce();
 }finally{manager.destroy();}
});

it('clears a due pacing sample on pause instead of forcing an early input after resume',async()=>{
 const {GameClient}=await import('./GameClient.js');const {InputManager}=await import('../input/InputManager.js');const manager=new InputManager({KeyZ:16},'a');let allowed=false;
 const prepared=vi.fn((input:any)=>input),sent=vi.fn(()=>true),client=Object.create(GameClient.prototype) as any;
 Object.assign(client,{negotiationInputs:new NegotiationInputs(),myPlayerId:'a',paused:false,lastInputTime:null,inputAccumulator:0,inputManager:manager,canonicalPilot:{mode:'canonical',canSample:()=>allowed,prepare:prepared,send:sent,renderState:()=>({players:new Map(),matchPhase:'match',winnerId:null}),drainHits:()=>[]},options:{onRenderState:vi.fn()}});
 try{client.renderTick(0);expect(client.canonicalInputWaiting).toBe(true);client.paused=true;client.renderTick(8);expect(client.canonicalInputWaiting).toBe(false);client.paused=false;allowed=true;client.renderTick(16);expect(prepared).not.toHaveBeenCalled();client.renderTick(25);expect(prepared).toHaveBeenCalledOnce();}finally{manager.destroy();}
});

it('calibrates only future slots from a first-attempt receipt without rewriting the sent command',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));const clock=(f.pilot as any).clock;clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:250,serverTick:1,serverProcessingMs:0});let now=500;const spy=vi.spyOn(performance,'now').mockImplementation(()=>now);
 try{expect(f.pilot.canSample(now)).toBe(true);const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:4,pressed:4,released:0})!;f.pilot.send(input);const sent=f.sent.find(s=>s.event==='canonical:input')!;const before=decode(sent.data);now=600;expect(clock.serverTarget(now)).toBe(29);sent.ack!(null,{ok:true,result:'accepted',serverTick:34});expect(clock.serverTarget(now)).toBe(34);expect(f.pilot.shadowStatus().receiptClockSamples).toBe(1);expect(f.pilot.canSample(now)).toBe(true);expect(clock.nextTick).toBeGreaterThan(input.tick);expect(decode(sent.data)).toEqual(before);}finally{spy.mockRestore();f.handlers.get('game:paused')!();}
});

it('does not apply stale receipt clock observations after pause cleanup',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));const clock=(f.pilot as any).clock,observe=vi.spyOn(clock,'observe');const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:4,pressed:4,released:0})!;f.pilot.send(input);const sent=f.sent.find(s=>s.event==='canonical:input')!;f.handlers.get('game:paused')!();sent.ack!(null,{ok:true,result:'accepted',serverTick:100});expect(observe).not.toHaveBeenCalled();expect(f.pilot.shadowStatus().receiptClockSamples).toBe(0);
});


it('does not expose live input before a correlated ready-room probe arrives',async()=>{
 const f=fixture(false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});
 await vi.waitFor(()=>expect(f.sent.some(s=>s.event==='canonical:probe')).toBe(true));
 expect(f.pilot.mode).toBe('negotiating');expect(f.pilot.canSample(performance.now())).toBe(false);
 expect(f.pilot.prepare({playerId:'a',tick:0,seq:0,held:2,pressed:2,released:0})).toBeUndefined();
 const probe=f.sent.find(s=>s.event==='canonical:probe')!;
 probe.ack!(null,{ok:true,...probe.data,serverTick:20,serverProcessingMs:0});
 await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 expect(f.pilot.canSample(performance.now())).toBe(true);
 expect(f.pilot.prepare({playerId:'a',tick:0,seq:0,held:2,pressed:2,released:0})!.tick).toBeGreaterThanOrEqual(26);
 expect(f.sent.filter(s=>s.event==='canonical:input')).toHaveLength(0);
});
it('cannot reactivate an epoch from a delayed startup probe',async()=>{
 const f=fixture(false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});
 await vi.waitFor(()=>expect(f.sent.some(s=>s.event==='canonical:probe')).toBe(true));
 const probe=f.sent.find(s=>s.event==='canonical:probe')!;f.handlers.get('canonical:epoch')!({generation:1,paused:true});
 probe.ack!(null,{ok:true,...probe.data,serverTick:20,serverProcessingMs:0});await Promise.resolve();await Promise.resolve();
 expect(f.pilot.mode).toBe('suspended');expect(f.pilot.canSample(performance.now())).toBe(false);
});


it('waits for room-wide readiness when the first startup probe is rejected',async()=>{
 const f=fixture(false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});
 await vi.waitFor(()=>expect(f.sent.some(s=>s.event==='canonical:probe')).toBe(true));
 f.sent.find(s=>s.event==='canonical:probe')!.ack!(null,{ok:false,error:'probe'});
 expect(f.pilot.mode).toBe('negotiating');
 await vi.waitFor(()=>expect(f.sent.filter(s=>s.event==='canonical:probe')).toHaveLength(2));
 const probe=f.sent.filter(s=>s.event==='canonical:probe')[1]!;
 probe.ack!(null,{ok:true,...probe.data,serverTick:8,serverProcessingMs:0});
 await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 expect(f.sent.filter(s=>s.event==='canonical:ready')).toHaveLength(1);
});
it('ignores a mismatched startup clock reply instead of exposing unanchored input',async()=>{
 const f=fixture(false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});
 await vi.waitFor(()=>expect(f.sent.some(s=>s.event==='canonical:probe')).toBe(true));
 const first=f.sent.find(s=>s.event==='canonical:probe')!;
 first.ack!(null,{ok:true,...first.data,id:'not-the-request',serverTick:80,serverProcessingMs:0});
 expect(f.pilot.mode).toBe('negotiating');expect(f.pilot.canSample(performance.now())).toBe(false);
 await vi.waitFor(()=>expect(f.sent.filter(s=>s.event==='canonical:probe')).toHaveLength(2));
 f.handlers.get('game:paused')!();const retry=f.sent.filter(s=>s.event==='canonical:probe')[1]!;
 retry.ack!(null,{ok:true,...retry.data,serverTick:80,serverProcessingMs:0});await Promise.resolve();
 expect(f.pilot.mode).toBe('suspended');
});


it('calibrates the input path with the exact neutral prefill and allocates no new command',async()=>{
 const f=fixture(false,false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.calibrations).toHaveLength(1));
 expect(f.pilot.mode).toBe('negotiating');expect((f.pilot as any).clock.nextTick).toBe(5);expect((f.pilot as any).model.tick).toBe(4);
 const initial=decode(f.sent.find(s=>s.event==='canonical:ready')!.data.initialCommands)as any[];expect(decode(f.calibrations[0]!.data)).toEqual(initial.at(-1));
 f.calibrations[0]!.ack!(null,{ok:true,result:'duplicate',serverTick:20});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));expect(f.pilot.shadowStatus().startupReceiptSamples).toBe(1);expect((f.pilot as any).clock.nextTick).toBe(5);
});
it('does not activate from a neutral receipt belonging to a suspended epoch',async()=>{
 const f=fixture(false,false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.calibrations).toHaveLength(1));f.handlers.get('game:paused')!();f.calibrations[0]!.ack!(null,{ok:true,result:'duplicate',serverTick:20});await Promise.resolve();await Promise.resolve();expect(f.pilot.mode).toBe('suspended');expect(f.pilot.shadowStatus().startupReceiptSamples).toBe(0);
});

it.each([true,false])('primes before activation only when adaptive lead is enabled (%s)',async adaptive=>{
 let now=1000;const spy=vi.spyOn(performance,'now').mockImplementation(()=>now);const f=fixture(false,false,false,true);(f.pilot as any).hooks.adaptiveLead=adaptive;
 try{f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.calibrations).toHaveLength(1));expect(f.pilot.mode).toBe('negotiating');
  const clock=(f.pilot as any).clock,seq=clock.nextTick;now=1300;f.calibrations[0]!.ack!(null,{ok:true,result:'duplicate',serverTick:5});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
  expect(clock.nextTick).toBe(seq);expect(f.pilot.shadowStatus().inputTransit).toMatchObject({lead:adaptive?8:6,observations:0,startupRttMs:adaptive?300:undefined});
  f.handlers.get('game:paused')!();expect(f.pilot.shadowStatus().inputTransit).toMatchObject({lead:6,startupRttMs:undefined});
 }finally{spy.mockRestore();}
});

it('waits for authority before rebasing an unissued slot beyond the replay budget',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const pilot=f.pilot as any,clock=pilot.clock,before={tick:clock.nextTick,seq:clock.seq};
 clock.anchor=undefined;clock.receiptBounds=undefined;clock.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:100,serverProcessingMs:0});
 expect(f.pilot.canSample(0)).toBe(false);expect({tick:clock.nextTick,seq:clock.seq}).toEqual(before);expect(pilot.model.tick-pilot.model.confirmedTick).toBeLessThanOrEqual(60);
 const engine=new GameEngine({playerIds:['a','b']});for(let i=0;i<100;i++)engine.tickGame(new Map());
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph({epoch:'one',simulation:engine.createCheckpoint(),held:new Map()})}));
 expect(f.pilot.canSample(0)).toBe(true);const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0});expect(input).toMatchObject({tick:106,pressed:16});expect(pilot.model.tick-pilot.model.confirmedTick).toBeLessThanOrEqual(60);
});

it('requests a bounded real draw for fresh contact between input polls, without replaying expired contact',()=>{
 const f=fixture(),p=f.pilot as any,request=vi.fn(),hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3};
 p.mode='canonical';p.hooks.requestPresentation=request;
 p.model={tick:104,needsResync:false,eventsAt:(t:number)=>t===101?{hits:[hit]}:undefined,contactHitlagAt:()=>[7,7]};
 p.requestContactPresentation();expect(request).toHaveBeenCalledOnce();
 hit.damage=0;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(2);p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(2);
 p.requestedContacts.clear();p.model.tick=108;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(2);
 p.model.tick=104;p.model.needsResync=true;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(2);
 p.model.needsResync=false;p.model.contactHitlagAt=()=>undefined;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(2);
});

it('activates buffered input only after the validated input-path receipt, once per epoch',async()=>{
 const f=fixture(false,false,false,true),activated=vi.fn(()=>expect(f.pilot.mode).toBe('canonical'));(f.hooks as any).activated=activated;
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.calibrations).toHaveLength(1));expect(activated).not.toHaveBeenCalled();
 f.calibrations[0]!.ack!(null,{ok:true,result:'duplicate',serverTick:0});await vi.waitFor(()=>expect(activated).toHaveBeenCalledOnce());
});

it('waits on an expired capped clock without consuming an identity, then uses refreshed evidence',async()=>{
 const f=fixture(false,false,true);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.sent.some(s=>s.event==='canonical:probe')).toBe(true));const initial=f.sent.find(s=>s.event==='canonical:probe')!;initial.ack!(null,{ok:true,...initial.data,serverTick:0,serverProcessingMs:0});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});
 const issued=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0})!,identity={tick:c.nextTick,seq:c.seq};
 const now=vi.spyOn(performance,'now').mockReturnValue(900);p.lastProbeAt=-Infinity;
 try{expect(f.pilot.canSample(900)).toBe(false);expect({tick:c.nextTick,seq:c.seq}).toEqual(identity);expect(f.pilot.shadowStatus().staleClockWaits).toBe(1);const probe=f.sent.filter(s=>s.event==='canonical:probe').at(-1)!;probe.ack!(null,{ok:true,...probe.data,serverTick:40,serverProcessingMs:0});await Promise.resolve();expect(c.isFresh(900)).toBe(true);expect(f.pilot.canSample(900)).toBe(true);const release=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:0,pressed:0,released:16})!;expect(release.tick).toBeGreaterThan(40);expect(release.seq-release.tick).toBe(issued.seq-issued.tick);expect(issued).toMatchObject({tick:5,seq:4,pressed:16});}finally{now.mockRestore();f.handlers.get('game:paused')!();}
});
it('uses accepted authority as a non-extrapolated floor when a fresh estimate trails it',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});
 const authority=new GameEngine({playerIds:['a','b']});for(let n=0;n<40;n++)authority.tickGame(new Map());
 f.handlers.get('canonical:authority')!(encode({version:2,epoch:'one',revision:1,outputPolicy:'per-tick',graph:encodeCheckpointGraph({epoch:'one',simulation:authority.createCheckpoint(),held:new Map()})}));
 expect(f.pilot.canSample(0)).toBe(true);expect(c.nextTick).toBe(46);expect(c.serverTarget(0)).toBe(0);expect(c.serverTarget(100)).toBe(6);
});

it('offers a fractional slot-wake hint without allocating a command',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));const p=f.pilot as any,c=p.clock;c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:0,serverProcessingMs:0});expect(f.pilot.canSample(0)).toBe(true);const issued=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0})!;const before={tick:c.nextTick,seq:c.seq};expect(f.pilot.nextSampleDelay(5)).toBeCloseTo(1000/60-5);expect({tick:c.nextTick,seq:c.seq}).toEqual(before);expect(issued.tick).toBe(6);
});
it('does not offer an eligibility hint through stale time or a replay-budget wait',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));const p=f.pilot as any,c=p.clock;c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:100,serverProcessingMs:0});const before={tick:c.nextTick,seq:c.seq};expect(f.pilot.nextSampleDelay(0)).toBeUndefined();expect(f.pilot.nextSampleDelay(900)).toBeUndefined();expect({tick:c.nextTick,seq:c.seq}).toEqual(before);f.handlers.get('game:paused')!();expect(f.pilot.nextSampleDelay(0)).toBeUndefined();
});


it('dispatches the original allocated identity before expensive replay and prediction',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,m=p.model,order:string[]=[],submit=m.submit.bind(m),reconcile=m.reconcileInputs.bind(m);let now=100,wireAt=0;
 const time=vi.spyOn(performance,'now').mockImplementation(()=>now);
 vi.spyOn(m,'submit').mockImplementation((...args:any[])=>{order.push('submit');return submit(...args);});
 vi.spyOn(m,'reconcileInputs').mockImplementation(()=>{order.push('predict');now+=300;return reconcile();});
 try{const dispatch=vi.fn((input:any)=>{wireAt=now;order.push('wire');f.pilot.send(input);});
  const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0},dispatch)!;
  expect(order.slice(0,3)).toEqual(['wire','submit','predict']);expect(wireAt).toBe(100);expect(now).toBeGreaterThanOrEqual(400);expect(dispatch).toHaveBeenCalledOnce();
  const packets=f.sent.filter(s=>s.event==='canonical:input');expect(packets).toHaveLength(1);expect((decode(packets[0]!.data) as any).input).toEqual(input);expect(input).toMatchObject({tick:5,seq:4,pressed:16});expect(m.tick).toBe(input.tick);
 }finally{time.mockRestore();f.handlers.get('game:paused')!();}
});
it('does not early-dispatch legacy or suspended samples',async()=>{
 const f=fixture(),dispatch=vi.fn(),sample={playerId:'a',tick:0,seq:0,held:0,pressed:0,released:0};expect(f.pilot.prepare(sample,dispatch)).toBe(sample);expect(dispatch).not.toHaveBeenCalled();
 f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));f.handlers.get('game:paused')!();expect(f.pilot.prepare(sample,dispatch)).toBeUndefined();expect(dispatch).not.toHaveBeenCalled();
});

it('lets binary attachment drain before multi-tick prediction and keeps its issued identity',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock,m=p.model,order:string[]=[],time=vi.spyOn(performance,'now').mockReturnValue(0);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:54,serverProcessingMs:0});
 try{expect(f.pilot.canSample(0)).toBe(true);const before=m.tick,submit=m.submit.bind(m);vi.spyOn(m,'submit').mockImplementation((...args:any[])=>{order.push('predict');return submit(...args);});const completed=vi.fn();
  const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0},issued=>{order.push('header');f.pilot.send(issued);queueMicrotask(()=>order.push('attachment'));},completed)!;
  expect(input.tick).toBe(60);expect(m.tick).toBe(before);expect(f.pilot.canSample(0)).toBe(false);expect(completed).not.toHaveBeenCalled();const identity={tick:c.nextTick,seq:c.seq};await Promise.resolve();
  expect(order.slice(0,3)).toEqual(['header','attachment','predict']);expect(m.tick).toBe(60);expect(completed).toHaveBeenCalledOnce();expect({tick:c.nextTick,seq:c.seq}).toEqual(identity);expect((decode(f.sent.filter(s=>s.event==='canonical:input').at(-1)!.data)as any).input).toEqual(input);
 }finally{time.mockRestore();f.handlers.get('game:paused')!();}
});
it('cancels deferred prediction on suspension without resending the original command',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));const p=f.pilot as any,c=p.clock,m=p.model,time=vi.spyOn(performance,'now').mockReturnValue(0);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:54,serverProcessingMs:0});
 try{expect(f.pilot.canSample(0)).toBe(true);const submit=vi.spyOn(m,'submit'),done=vi.fn(),dispatch=vi.fn(input=>f.pilot.send(input));f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0},dispatch,done);f.handlers.get('game:paused')!();await Promise.resolve();expect(dispatch).toHaveBeenCalledOnce();expect(submit).not.toHaveBeenCalled();expect(done).not.toHaveBeenCalled();expect(p.pendingPrediction).toBeUndefined();}finally{time.mockRestore();}
});


it.each([true,false])('keeps pending intent inside the arrival margin and reserves one idle slot (%s)',async pending=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;p.transitReserve.prime(300);c.advanceTo(17);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:10,serverProcessingMs:0});const before={tick:c.nextTick,seq:c.seq},offset=c.seq-c.nextTick;
 expect(f.pilot.canSample(0,pending)).toBe(true);expect(c.nextTick).toBe(17);expect(c.seq-c.nextTick).toBe(offset);if(pending)expect({tick:c.nextTick,seq:c.seq}).toEqual(before);
 expect(p.currentInputLead).toBe(7);const input=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:64,pressed:64,released:0})!;expect(input.tick).toBe(17);expect(input.seq-input.tick).toBe(offset);
});
it('rebases pending intent when its slot falls below six future ticks and still blocks stale clocks',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;p.transitReserve.prime(300);c.advanceTo(17);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:12,serverProcessingMs:0});
 expect(f.pilot.canSample(0,true)).toBe(true);expect(c.nextTick).toBe(20);const before={tick:c.nextTick,seq:c.seq};expect(f.pilot.canSample(900,true)).toBe(false);expect({tick:c.nextTick,seq:c.seq}).toEqual(before);
});
it('does not retain a pending slot behind the model head',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;p.transitReserve.prime(300);c.advanceTo(17);while(p.model.tick<18)p.model.advance();c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:10,serverProcessingMs:0});expect(f.pilot.canSample(0,true)).toBe(true);expect(c.nextTick).toBe(18);
});
it('wakes fresh authority-discovered contact and revisions without waking stale packets or expired freezes',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,m=p.model,head=m.tick,request=vi.fn(),hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:10};p.hooks.requestPresentation=request;
 vi.spyOn(m,'eventsAt').mockImplementation((...args:unknown[])=>args[0]===head?{hits:[hit],kos:[]}:undefined);const duration=vi.spyOn(m,'contactHitlagAt').mockReturnValue([7,7]);
 const engine=new GameEngine({playerIds:['a','b']}),anchor={epoch:'one',simulation:engine.createCheckpoint(),held:new Map()},packet=(revision:number)=>encode({version:2,epoch:'one',revision,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)});
 f.handlers.get('canonical:authority')!(packet(2));expect(request).toHaveBeenCalledOnce();expect(request).toHaveBeenLastCalledWith(true);f.handlers.get('canonical:authority')!(packet(1));expect(request).toHaveBeenCalledOnce();
 hit.damage=0;f.handlers.get('canonical:authority')!(packet(3));expect(request).toHaveBeenCalledTimes(2);hit.damage=5;duration.mockReturnValue([0,0]);f.handlers.get('canonical:authority')!(packet(4));expect(request).toHaveBeenCalledTimes(2);
 duration.mockReturnValue([7,7]);p.mode='suspended';f.handlers.get('canonical:authority')!(packet(5));expect(request).toHaveBeenCalledTimes(2);
});


it('requests each live hit-to-Shield-to-hit handoff but not geometry-only changes or expired returns',()=>{
 const f=fixture(),p=f.pilot as any,request=vi.fn(),hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:10,worldX:20};p.mode='canonical';p.hooks.requestPresentation=request;p.model={tick:104,needsResync:false,eventsAt:(t:number)=>t===101?{hits:[hit]}:undefined,contactHitlagAt:()=>[7,7]};
 p.requestContactPresentation();hit.damage=0;p.requestContactPresentation();hit.damage=3;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(3);hit.worldX=30;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(3);
 p.model.tick=108;hit.damage=0;p.requestContactPresentation();expect(request).toHaveBeenCalledTimes(3);
});


it('wakes a live long-hitlag contact discovered fourteen ticks late but rejects an expired revision',()=>{
 const f=fixture(),p=f.pilot as any,request=vi.fn(),hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:10},events=vi.fn((t:number)=>t===101?{hits:[hit]}:undefined);p.mode='canonical';p.hooks.requestPresentation=request;p.model={tick:115,needsResync:false,eventsAt:events,contactHitlagAt:()=>[15,12]};
 p.requestContactPresentation();expect(request).toHaveBeenCalledOnce();expect(events.mock.calls.length).toBe(33);p.model.tick=116;hit.damage=0;p.requestContactPresentation();expect(request).toHaveBeenCalledOnce();
});


it.each([6,7,8])('quiet polling leaves an admissible fresh-intent slot at reserve %s',async reserve=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;p.transitReserve.prime(reserve===6?180:reserve===7?220:280);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:10,serverProcessingMs:0});
 expect(f.pilot.canSample(0,false)).toBe(true);const idle=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:0,pressed:0,released:0})!,before={tick:c.nextTick,seq:c.seq};expect(idle.tick).toBe(10+Math.max(6,reserve-1));expect(f.pilot.canSample(0,false)).toBe(false);
 expect(f.pilot.canSample(0,true)).toBe(true);expect({tick:c.nextTick,seq:c.seq}).toEqual(before);const press=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:64,pressed:64,released:0})!;expect(press.tick).toBe(idle.tick+1);expect(press.seq-idle.seq).toBe(1);expect(press.tick-10).toBeLessThanOrEqual(8);expect(f.pilot.canSample(900,true)).toBe(false);
});
it('keeps fixed-lead experiments fixed when headroom is enabled for adaptive clients',async()=>{
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));const p=f.pilot as any,c=p.clock;p.hooks.adaptiveLead=false;p.transitReserve.prime(300);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:10,serverProcessingMs:0});expect(f.pilot.canSample(0,false)).toBe(true);expect(c.nextTick).toBe(16);f.pilot.prepare({playerId:'a',tick:0,seq:0,held:0,pressed:0,released:0});expect(f.pilot.canSample(0,true)).toBe(false);
});

it('reads frozen local sampling demand without assigning inputs or changing checkpoints',async()=>{
 const f=fixture();expect(f.pilot.hasFrozenLocalInput()).toBe(false);f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,cp=p.model.checkpoint(),clock=[p.clock.nextTick,p.clock.seq];
 cp.simulation.data.state.players.a.hitlagFramesRemaining=4;p.model.reconcileAuthoritative(cp,100,true);
 const before=encodeCheckpoint(p.model.checkpoint().simulation);expect(f.pilot.hasFrozenLocalInput()).toBe(true);expect([p.clock.nextTick,p.clock.seq]).toEqual(clock);expect(encodeCheckpoint(p.model.checkpoint().simulation)).toBe(before);
 p.mode='suspended';expect(f.pilot.hasFrozenLocalInput()).toBe(false);
});

it('retains the quiet arrival floor for a fresh release without changing issued identities or late admission',async()=>{
 const {TickInputHistory}=await import('@smash/engine');
 const f=fixture();f.handlers.get('canonical:checkpoint')!({checkpoint:f.wire});await vi.waitFor(()=>expect(f.pilot.mode).toBe('canonical'));
 const p=f.pilot as any,c=p.clock;const original=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:16,pressed:16,released:0})!;f.pilot.send(original);const wire=f.sent.find(s=>s.event==='canonical:input')!.data;const bytes=Array.from(wire as Uint8Array),offset=c.seq-c.nextTick;
 // Captured relative boundary: estimate 552, next unissued 558, reserve 8.
 // A 230 ms burst delivered the old six-ahead release thirteen ticks late.
 p.transitReserve.prime(311);c.anchor=undefined;c.receiptBounds=undefined;c.observe({epoch:'one',generation:0,clientSentMs:0,clientReceivedMs:0,serverTick:10,serverProcessingMs:0});c.advanceTo(16);
 expect(f.pilot.canSample(0,true)).toBe(true);expect(c.nextTick).toBe(18);expect(c.seq-c.nextTick).toBe(offset);
 const release=f.pilot.prepare({playerId:'a',tick:0,seq:0,held:0,pressed:0,released:16})!;expect(release).toMatchObject({tick:18,released:16});expect(Array.from(wire as Uint8Array)).toEqual(bytes);expect(original).toMatchObject({tick:5,seq:4,pressed:16});
 const packet=(tick:number)=>({version:2 as const,epoch:'one',playerId:'a',tick,seq:tick+offset,input:{playerId:'a',tick,seq:tick+offset,held:0,pressed:0,released:16}});const history=new TickInputHistory('one',['a'],12,8);
 expect(history.accept('a',packet(16),29)).toBe('too-old');expect(history.accept('a',packet(release.tick),29)).toBe('accepted');expect(history.accept('a',packet(38),29)).toBe('too-future');
 f.handlers.get('game:paused')!();
});
