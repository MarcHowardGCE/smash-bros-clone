import{it,expect,vi}from'vitest';
import{GameEngine}from'./GameEngine.js';
import{RollbackMatch,type RollbackAnchor}from'./RollbackMatch.js';
import{checkpointFingerprint}from'../checkpointCodec.js';
import{INPUT_BITS as B,PlayerStateEnum as S,getCharacterStats,type CharacterId,type InputEvent}from'@smash/shared';
const fighters:CharacterId[]=['all-rounder','abe-lincoln','swift','moonshine','hulk-hoagie','mr-wrong','loopy','mrs-tasselbottom','zane-corvo','velvet-reply'];
function command(id:string,tick:number){
 const pressed=id==='b'&&tick===5?B.ATTACK:id==='a'&&tick===35?B.JUMP:0;
 const input:InputEvent={playerId:id,tick,seq:tick-1,held:pressed,pressed,released:tick===6?B.ATTACK:0};
 return {version:2 as const,epoch:'one',playerId:id,tick,seq:tick-1,input};
}
function setup(fighter:CharacterId='all-rounder',facing:1|-1=1,count=2){
 const players=['a','b','c','d'].slice(0,count),engine=new GameEngine({playerIds:players,characterIds:{a:fighter}}),initial=engine.createCheckpoint();
 for(const[i,id]of players.entries())Object.assign(initial.data.state.players[id]!,{
  x:i===0?640:i===1?640+30*facing:850+i*60,y:500-getCharacterStats(initial.data.state.players[id]!.characterId).hurtboxRadius,
  vx:0,vy:0,state:S.IDLE,stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,artCue:undefined,facing:i===0?facing:-facing,
 });
 engine.restoreCheckpoint(initial);return{engine,initial,players};
}
for(const fighter of fighters)for(const facing of [-1,1]as const){
 it(`${fighter} facing ${facing} converges after delayed attack/jump batches`,()=>{
  const{engine,initial,players}=setup(fighter,facing),model=new RollbackMatch(initial,'one',64,32);
  const pending:ReturnType<typeof command>[]=[];let observedMiss=false,totalReplay=0;
  for(let tick=1;tick<=80;tick++){
   const frame=new Map<string,InputEvent>();
   for(const id of players){const c=command(id,tick);frame.set(id,c.input);if(id==='a')expect(model.submit(id,c)).toBe('accepted');else pending.push(c);}
   engine.tickGame(frame);
   if(tick===16)observedMiss=engine.createCheckpoint().data.state.players.a!.percent>0&&model.checkpoint().simulation.data.state.players.a!.percent===0;
   if(tick%6===0){for(let i=pending.length-1;i>=0;i--)if(pending[i]!.tick<=tick-12){const c=pending.splice(i,1)[0]!;expect(model.submit(c.playerId,c)).toBe('accepted');}const result=model.reconcileInputs();expect(result.status).toBe('replayed');totalReplay+=result.replayedTicks;}
   expect(model.advance()).toBe(true);
  }
  for(const c of pending)expect(model.submit(c.playerId,c)).toBe('accepted');expect(model.reconcileInputs().status).toBe('replayed');
  expect(observedMiss).toBe(true);expect(totalReplay).toBeGreaterThan(0);
  expect(checkpointFingerprint(model.checkpoint().simulation)).toBe(checkpointFingerprint(engine.createCheckpoint()));
  expect(model.checkpointCount).toBeLessThanOrEqual(64);
 });
}
it.each([2,3,4])('replays reordered multi-peer input exactly for %i participants',count=>{
 const{engine,initial,players}=setup('all-rounder',1,count),model=new RollbackMatch(initial,'one',64,32),pending:ReturnType<typeof command>[]=[];
 for(let tick=1;tick<=40;tick++){
  const frame=new Map<string,InputEvent>();for(const id of players){const c=command(id,tick);frame.set(id,c.input);pending.push(c);}engine.tickGame(frame);
  if(tick%8===0){for(const c of pending.splice(0).reverse())expect(model.submit(c.playerId,c)).toBe('accepted');expect(model.reconcileInputs().status).toBe('replayed');}
  model.advance();
 }
 expect(checkpointFingerprint(model.checkpoint().simulation)).toBe(checkpointFingerprint(engine.createCheckpoint()));
});
it('restores an authoritative percent correction and replays known future commands',()=>{
 const{engine,initial,players}=setup(),model=new RollbackMatch(initial,'one');let anchor:RollbackAnchor|undefined;
 for(let tick=1;tick<=30;tick++){
  const frame=new Map<string,InputEvent>(),held=new Map<string,{tick:number;input:InputEvent}>();
  for(const id of players){const c=command(id,tick);model.submit(id,c);frame.set(id,c.input);held.set(id,{tick,input:c.input});}
  model.advance();engine.tickGame(frame);
  if(tick===20){const changed=engine.createCheckpoint();changed.data.state.players.a!.percent=123.25;engine.restoreCheckpoint(changed);anchor={epoch:'one',simulation:engine.createCheckpoint(),held};}
 }
 expect(model.reconcileAuthoritative(anchor!,1)).toEqual({status:'replayed',replayedTicks:10});
 expect(checkpointFingerprint(model.checkpoint().simulation)).toBe(checkpointFingerprint(engine.createCheckpoint()));
});
it('requires resync without mutating simulation when the replay budget is exceeded',()=>{
 const{initial}=setup(),model=new RollbackMatch(initial,'one',16,4);for(let t=0;t<12;t++)model.advance();
 const before=checkpointFingerprint(model.checkpoint());expect(model.submit('b',command('b',5))).toBe('accepted');
 expect(model.reconcileInputs()).toEqual({status:'resync-required',replayedTicks:0});expect(model.needsResync).toBe(true);
 expect(checkpointFingerprint(model.checkpoint())).toBe(before);expect(()=>model.advance()).toThrow('resync');
});
it('rejects invalid authoritative anchors atomically and ignores older confirmed anchors',()=>{
 const{initial}=setup(),model=new RollbackMatch(initial,'one');model.advance();const anchor=model.checkpoint();
 model.reconcileAuthoritative(anchor,1);const before=checkpointFingerprint(model.checkpoint());
 const bad=structuredClone(anchor);bad.held.set('outsider',{tick:1,input:command('outsider',1).input});expect(()=>model.reconcileAuthoritative(bad,2)).toThrow();expect(checkpointFingerprint(model.checkpoint())).toBe(before);
 expect(model.reconcileAuthoritative({epoch:'one',simulation:initial,held:new Map()},2).status).toBe('stale');
});

it('rejects foreign epochs and ignores reordered authority revisions',()=>{
 const {initial}=setup(),model=new RollbackMatch(initial,'one');model.advance();const anchor=model.checkpoint();model.reconcileAuthoritative(anchor,2);const before=checkpointFingerprint(model.checkpoint());
 expect(()=>model.reconcileAuthoritative({...anchor,epoch:'other'},3)).toThrow('epoch');const changed=structuredClone(anchor);changed.simulation.data.state.players.a!.percent=99;
 expect(model.reconcileAuthoritative(changed,1).status).toBe('stale');expect(checkpointFingerprint(model.checkpoint())).toBe(before);expect(model.reconcileAuthoritative(changed,3).status).toBe('replayed');expect(model.checkpoint().simulation.data.state.players.a!.percent).toBe(99);
});

it('recovers a blocked model from a fresh authoritative anchor',()=>{
 const {initial,engine,players}=setup(),model=new RollbackMatch(initial,'one',16,4);let held=new Map<string,{tick:number;input:InputEvent}>();
 for(let tick=1;tick<=12;tick++){model.advance();held=new Map(players.map(id=>[id,{tick,input:command(id,tick).input}]));engine.tickGame(new Map([...held].map(([id,last])=>[id,last.input])));}
 model.submit('b',command('b',5));expect(model.reconcileInputs().status).toBe('resync-required');expect(model.reconcileAuthoritative({epoch:'one',simulation:engine.createCheckpoint(),held},1)).toEqual({status:'replayed',replayedTicks:0});
 expect(model.needsResync).toBe(false);expect(checkpointFingerprint(model.checkpoint().simulation)).toBe(checkpointFingerprint(engine.createCheckpoint()));expect(model.advance()).toBe(true);
});

it('bounds retained checkpoints and returns detached state',()=>{
 const {initial}=setup(),model=new RollbackMatch(initial,'one',16,4);for(let tick=0;tick<500;tick++)model.advance();expect(model.checkpointCount).toBe(16);const checkpoint=model.checkpoint();checkpoint.simulation.data.state.players.a!.percent=999;checkpoint.held.set('foreign',{tick:1,input:command('foreign',1).input});expect(model.checkpoint().simulation.data.state.players.a!.percent).toBe(0);expect(model.checkpoint().held.has('foreign')).toBe(false);
});

it('captures per-tick hit outputs without retaining them in simulation state',()=>{
 const {initial,engine,players}=setup(),model=new RollbackMatch(initial,'one',120,60,6,true);let hits=0;
 for(let tick=1;tick<=30;tick++){const frame=new Map<string,InputEvent>();for(const id of players){const c=command(id,tick);model.submit(id,c);frame.set(id,c.input);}model.advance();engine.tickGame(frame);engine.clearHitEvents();engine.getKOEvents();hits+=model.eventsAt(tick)!.hits.length;expect(checkpointFingerprint(model.checkpoint().simulation)).toBe(checkpointFingerprint(engine.createCheckpoint()));}
 expect(hits).toBeGreaterThan(0);expect(model.checkpoint().simulation.data.hitEvents).toEqual([]);
});

it('recovers from an older validated anchor by discarding oversized prediction without discarding commands',()=>{
 const {initial,engine,players}=setup(),model=new RollbackMatch(initial,'one',32,4);
 let anchor:RollbackAnchor|undefined;
 for(let tick=1;tick<=12;tick++){
  const inputs=new Map<string,InputEvent>();
  for(const id of players){const c=command(id,tick);inputs.set(id,c.input);if(!(id==='b'&&tick===5))model.submit(id,c);}
  model.advance();engine.tickGame(inputs);
  if(tick===2)anchor={epoch:'one',simulation:engine.createCheckpoint(),held:new Map([...inputs].map(([id,input])=>[id,{tick,input}]))};
 }
 model.submit('b',command('b',5));expect(model.reconcileInputs().status).toBe('resync-required');
 expect(model.reconcileAuthoritative(anchor!,1).status).toBe('resync-required');
 expect(model.reconcileAuthoritative(anchor!,1,true)).toEqual({status:'replayed',replayedTicks:0});
 expect(model.tick).toBe(2);expect(model.needsResync).toBe(false);
 expect(model.inputAt('b',5)).toEqual(command('b',5));expect(model.inputAt('a',12)).toEqual(command('a',12));
 for(let tick=3;tick<=12;tick++)model.advance();
 expect(checkpointFingerprint(model.checkpoint().simulation)).toBe(checkpointFingerprint(engine.createCheckpoint()));
 expect(model.reconcileAuthoritative(anchor!,0,true).status).toBe('stale');
 const bad=structuredClone(anchor!);bad.held.set('outsider',{tick:1,input:command('outsider',1).input});
 const before=checkpointFingerprint(model.checkpoint());expect(()=>model.reconcileAuthoritative(bad,2,true)).toThrow();expect(checkpointFingerprint(model.checkpoint())).toBe(before);
});

for(const fighter of fighters)for(const facing of [-1,1] as const)it(fighter+' '+facing+' exact authority reuse preserves the head, output ticks and future input',()=>{
 const {initial,players}=setup(fighter,facing),fast=new RollbackMatch(initial,'one',120,60,6,true),baseline=new RollbackMatch(initial,'one',120,60,6,true,false);
 for(let tick=1;tick<=24;tick++)for(const model of [fast,baseline]){for(const id of players)model.submit(id,command(id,tick));model.advance();}
 const anchor=fast.checkpointAt(4)!,before=checkpointFingerprint(fast.checkpoint()),outputs=Array.from({length:25},(_,i)=>fast.eventsAt(i));
 const ticks=vi.spyOn((fast as any).engine,'tickGame');
 expect(fast.reconcileAuthoritative(anchor,1)).toEqual({status:'replayed',replayedTicks:0,reused:true});expect(ticks).not.toHaveBeenCalled();ticks.mockRestore();
 expect(baseline.reconcileAuthoritative(anchor,1).replayedTicks).toBe(20);
 expect(checkpointFingerprint(fast.checkpoint())).toBe(before);expect(checkpointFingerprint(fast.checkpoint())).toBe(checkpointFingerprint(baseline.checkpoint()));
 expect(Array.from({length:25},(_,i)=>fast.eventsAt(i))).toEqual(outputs);
 for(let tick=25;tick<=40;tick++)for(const model of [fast,baseline]){for(const id of players)model.submit(id,command(id,tick));model.advance();}
 expect(checkpointFingerprint(fast.checkpoint())).toBe(checkpointFingerprint(baseline.checkpoint()));
 anchor.simulation.data.state.players.a!.percent=999;expect(fast.checkpoint().simulation.data.state.players.a!.percent).not.toBe(999);
 expect(fast.reconcileAuthoritative(fast.checkpointAt(30)!,0).status).toBe('stale');
});
function neutralReuseModel(max=60){const {initial}=setup();const model=new RollbackMatch(initial,'one',120,max,6,true);for(let i=0;i<20;i++)model.advance();return model;}
it('does not reuse when dirty commands invalidate retained prediction',()=>{
 const model=neutralReuseModel(),anchor=model.checkpointAt(4)!;model.submit('b',command('b',5));
 const result=model.reconcileAuthoritative(anchor,1);expect(result.reused).toBeUndefined();expect(result.replayedTicks).toBe(16);expect(model.checkpoint().simulation.data.state.players.a!.percent).toBeGreaterThan(0);
});
it('compares held-input history and exact sub-pixel state rather than approximate positions',()=>{
 for(const kind of ['held','state']){
  const model=neutralReuseModel(),anchor=model.checkpointAt(4)!;
  if(kind==='held')anchor.held.set('a',{tick:4,input:{playerId:'a',tick:4,seq:3,held:B.RIGHT,pressed:0,released:0}});
  else anchor.simulation.data.state.players.a!.percent=1e-10;
  const result=model.reconcileAuthoritative(anchor,1);expect(result.reused).toBeUndefined();expect(result.replayedTicks).toBe(16);
 }
});
it('retains budget, epoch and held validation before exact-match reuse',()=>{
 const model=neutralReuseModel(8),anchor=model.checkpointAt(4)!,before=checkpointFingerprint(model.checkpoint());
 expect(()=>model.reconcileAuthoritative({...anchor,epoch:'other'},1)).toThrow();
 const bad=structuredClone(anchor);bad.held.set('outsider',{tick:1,input:command('outsider',1).input});expect(()=>model.reconcileAuthoritative(bad,1)).toThrow();
 expect(checkpointFingerprint(model.checkpoint())).toBe(before);expect(model.reconcileAuthoritative(anchor,1).status).toBe('resync-required');expect(model.needsResync).toBe(true);
 const near=model.checkpointAt(18)!;expect(model.reconcileAuthoritative(near,2).reused).toBeUndefined();expect(model.needsResync).toBe(false);
});
it('explicit discarded-prediction recovery still restores the anchor tick',()=>{
 const model=neutralReuseModel(),anchor=model.checkpointAt(10)!;
 expect(model.reconcileAuthoritative(anchor,1,true)).toEqual({status:'replayed',replayedTicks:0});expect(model.tick).toBe(10);
});


function pendingContactFixture(max=60){
 const {initial}=setup('zane-corvo'),packet=(id:string,tick:number)=>({version:2 as const,epoch:'one',playerId:id,tick,seq:tick-1,input:{playerId:id,tick,seq:tick-1,held:id==='a'?B.SHIELD:tick===5?B.ATTACK:0,pressed:id==='b'&&tick===5?B.ATTACK:0,released:0}});
 const server=new RollbackMatch(initial,'one',120,60,6,true);let contact=0;
 for(let t=1;t<=30;t++){for(const id of ['a','b'])server.submit(id,packet(id,t));server.advance();if(!contact&&server.eventsAt(t)?.hits.length)contact=t;}
 expect(contact).toBeGreaterThan(0);const anchor=server.checkpointAt(contact+2)!;
 const client=()=>{const model=new RollbackMatch(initial,'one',120,max,6,true);for(let t=1;t<=30;t++){model.submit('a',packet('a',t));model.advance();}model.submit('b',packet('b',5));return model;};
 return {client,anchor,contact,server};
}
it('observes a pending pre-anchor local-victim contact before retiring history, with unchanged final authority',()=>{
 const f=pendingContactFixture(),m=f.client(),reference=f.client();reference.reconcileInputs();reference.reconcileAuthoritative(f.anchor,1);
 const spy=vi.spyOn(GameEngine.prototype,'tickGame');const result=m.reconcileAuthoritative(f.anchor,1);const work=spy.mock.calls.length;spy.mockRestore();
 expect(result.reused).toBeUndefined();expect(result.replayedTicks).toBe(work);expect(work).toBeLessThanOrEqual(60);
 expect(m.eventsAt(f.contact)?.hits).toEqual(f.server.eventsAt(f.contact)?.hits);expect(m.checkpointAt(f.contact)).toBeUndefined();
 const hit=m.eventsAt(f.contact)!.hits[0]!;expect(m.contactHitlagAt(f.contact,0,hit)).toEqual(f.server.contactHitlagAt(f.contact,0,hit));expect(m.contactHitlagAt(f.contact,0,hit)!.some(n=>n>0)).toBe(true);
 expect(checkpointFingerprint(m.checkpoint())).toBe(checkpointFingerprint(reference.checkpoint()));
});
it('keeps total pre/post-anchor work inside one replay budget and still accepts authority when observation cannot fit',()=>{
 const f=pendingContactFixture(20),m=f.client(),spy=vi.spyOn(GameEngine.prototype,'tickGame');const result=m.reconcileAuthoritative(f.anchor,1);const work=spy.mock.calls.length;spy.mockRestore();
 expect(result.status).toBe('replayed');expect(work).toBe(30-f.anchor.simulation.data.tick);expect(work).toBeLessThanOrEqual(30);expect(result.replayedTicks).toBe(work);expect(m.eventsAt(f.contact)?.hits.length??0).toBe(0);expect(m.needsResync).toBe(false);expect(m.tick).toBe(30);
});
it('validates an authority packet before doing pending contact work',()=>{
 const f=pendingContactFixture(),m=f.client(),before=checkpointFingerprint(m.checkpoint()),invalid=structuredClone(f.anchor);invalid.held.set('outsider',{tick:5,input:command('outsider',5).input});
 const spy=vi.spyOn(GameEngine.prototype,'tickGame');expect(()=>m.reconcileAuthoritative(invalid,1)).toThrow('held');expect(spy).not.toHaveBeenCalled();spy.mockRestore();expect(checkpointFingerprint(m.checkpoint())).toBe(before);expect(m.eventsAt(f.contact)?.hits.length??0).toBe(0);
});
it('retains detached contact timing only for compatible identities and the existing output window',()=>{
 const f=pendingContactFixture(),hit=f.server.eventsAt(f.contact)!.hits[0]!,copy=f.server.contactHitlagAt(f.contact,0,hit)!;copy[0]=999;
 expect(f.server.contactHitlagAt(f.contact,0,hit)![0]).not.toBe(999);expect(f.server.contactHitlagAt(f.contact,1,hit)).toBeUndefined();expect(f.server.contactHitlagAt(f.contact,0,{...hit,damage:hit.damage+1})).toBeUndefined();expect(f.server.contactHitlagAt(f.contact,0,{...hit,attackerId:'foreign'})).toBeUndefined();
 expect(Object.keys(f.server.eventsAt(f.contact)!)).toEqual(['hits','kos']);for(let t=30;t<160;t++)f.server.advance();expect(f.server.contactHitlagAt(f.contact,0,hit)).toBeUndefined();
});

it('keeps checkpoint graphs and held inputs detached while matching the legacy envelope fingerprint',()=>{
 const {initial,players}=setup('loopy',-1,4),model=new RollbackMatch(initial,'one');
 for(let tick=1;tick<=8;tick++){for(const id of players)expect(model.submit(id,command(id,tick))).toBe('accepted');model.reconcileInputs();model.advance();}
 const internals=model as any,legacy=structuredClone({epoch:'one',simulation:internals.engine.createCheckpoint(),held:new Map(players.filter(id=>internals.held.has(id)).map(id=>[id,internals.held.get(id)]))});
 const snapshot=model.checkpoint(),expected=checkpointFingerprint(legacy);expect(checkpointFingerprint(snapshot)).toBe(expected);
 snapshot.held.get('a')!.input.held=0xffff;snapshot.simulation.data.state.players.a!.percent=999;
 (snapshot.simulation.controllers[0]![1].states[0]![1] as any).externalMutation=true;
 expect(checkpointFingerprint(model.checkpoint())).toBe(expected);expect(checkpointFingerprint(model.checkpointAt(model.tick)!)).toBe(expected);
 expect([...model.checkpoint().held.keys()]).toEqual(players);
});

it('reports pending replay work without advancing or reconciling it',()=>{const {initial}=setup(),m=new RollbackMatch(initial,'one',64,32);for(let i=0;i<5;i++)m.advance();expect(m.pendingReplayTicks).toBe(0);m.submit('b',command('b',3));const hash=checkpointFingerprint(m.checkpoint());expect(m.pendingReplayTicks).toBe(3);expect(m.tick).toBe(5);expect(checkpointFingerprint(m.checkpoint())).toBe(hash);m.reconcileInputs();expect(m.pendingReplayTicks).toBe(0);});

it('reads detached retained players without exposing or extending rollback history',()=>{
 const {initial}=setup(),model=new RollbackMatch(initial,'one',16,4);
 for(let tick=0;tick<12;tick++)model.advance();
 expect(model.checkpointPlayersAt(8)).toEqual(model.checkpointAt(8)!.simulation.data.state.players);
 const players=model.checkpointPlayersAt(8)!;players.a!.percent=999;delete players.b;
 expect(model.checkpointPlayersAt(8)).toEqual(model.checkpointAt(8)!.simulation.data.state.players);
 expect(model.checkpointPlayersAt(8)!.a!.percent).toBe(0);
 expect(model.submit('b',command('b',10))).toBe('accepted');
 expect(model.reconcileInputs().status).toBe('replayed');
 expect(model.checkpointPlayersAt(12)).toEqual(model.checkpointAt(12)!.simulation.data.state.players);
 for(let tick=12;tick<40;tick++)model.advance();
 expect(model.checkpointCount).toBe(16);expect(model.checkpointPlayersAt(8)).toBeUndefined();
 expect(model.checkpointAt(8)).toBeUndefined();
});
