import {encode} from '@msgpack/msgpack';
import {it,expect} from 'vitest';
import {GameEngine} from '@smash/engine/simulation';
import {RollbackMatch} from '@smash/engine/rollback';
import {checkpointFingerprint} from '@smash/engine';
import {CanonicalClientPilot} from './CanonicalClientPilot.js';
const ids=['a','b','observer'];
function input(id:string,tick:number){const held=id==='a'&&tick>=10&&tick<22?8:0;return {version:2 as const,epoch:'one',playerId:id,tick,seq:tick-1,input:{playerId:id,tick,seq:tick-1,held,pressed:id==='a'&&tick===10?8:0,released:id==='a'&&tick===22?8:0}};}
function fixture(){const e=new GameEngine({playerIds:ids,characterIds:{a:'zane-corvo',b:'velvet-reply',observer:'all-rounder'}}),initial=e.createCheckpoint();for(const [id,p]of Object.entries(initial.data.state.players))Object.assign(p,{x:id==='a'?415:id==='b'?865:234,y:id==='a'?322:472,vx:0,vy:0,state:'IDLE',stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,respawnTimer:0});
 const server=new RollbackMatch(initial,'one',120,60,6,true),client=new RollbackMatch(initial,'one',120,60,6,true);for(let tick=1;tick<=90;tick++){for(const id of ids)server.submit(id,input(id,tick));server.advance();if(tick<=30){for(const id of ['b','observer'])client.submit(id,input(id,tick));client.advance();}}
 const pilot=new CanonicalClientPilot({on:()=>{}} as any,{playerId:()=> 'observer',nextSeq:()=>0,setSeq:()=>{},adopt:()=>{},reset:()=>{}} as any);Object.assign(pilot,{model:client,committed:client.snapshot(),mode:'canonical'});return {server,client,pilot};}
it('continues an observed fall when matching authority retires its rollback checkpoints',()=>{
 const {server,client,pilot}=fixture();pilot.renderState();for(let t=1;t<=31;t++)client.submit('a',input('a',t));for(const id of ['b','observer'])client.submit(id,input(id,31));client.reconcileInputs();client.advance();
 const shown=pilot.renderState()!;expect(pilot.presentationTick('a')).toBe(10);expect(shown.players.get('a')!.y).toBe(322);
 const matched=client.reconcileAuthoritative(server.checkpointAt(30)!,1);expect(matched.reused).toBe(true);expect(client.checkpointAt(11)).toBeUndefined();
 for(const id of ids)client.submit(id,input(id,32));client.advance();const next=pilot.renderState()!;
 expect(pilot.presentationTick('a')).toBe(11);expect(client.presentationHistoryStatus().verifiedAnchors).toBeGreaterThan(0);expect(client.presentationHistoryStatus().reads).toBeGreaterThan(0);expect(client.presentationHistoryStatus().frames).toBeLessThanOrEqual(24);expect(next.players.get('a')!.y).toBeLessThan(330);expect(next.players.get('a')!.isGrounded).toBe(false);expect(next.players.get('observer')).toEqual({...next.players.get('observer'),...client.snapshot().players.observer});
 for(let t=33;t<=90;t++){for(const id of ids)client.submit(id,input(id,t));client.reconcileInputs();client.advance();if(t%5===0)client.reconcileAuthoritative(server.checkpointAt(t-1)!,t);pilot.renderState();}
 expect(pilot.presentationTick('a')).toBe(90);expect(client.presentationHistoryStatus().frames).toBe(0);expect(client.presentationHistoryStatus().requestedFrom).toBeUndefined();expect((pilot as any).remoteRecovery.metrics.aborts).toBe(0);expect(checkpointFingerprint(client.checkpoint())).toBe(checkpointFingerprint(server.checkpoint()));
});

function beginFall(){const f=fixture();f.pilot.renderState();for(let t=1;t<=31;t++)f.client.submit('a',input('a',t));for(const id of ['b','observer'])f.client.submit(id,input(id,31));f.client.reconcileInputs();f.client.advance();f.pilot.renderState();return f;}
function next(f:ReturnType<typeof fixture>){for(const id of ids)f.client.submit(id,input(id,32));f.client.advance();return f.pilot.renderState()!;}
it('reports the exact missing-history fallback when presentation retention is not requested',()=>{
 const f=beginFall();f.client.requestPresentationHistory(undefined);f.client.reconcileAuthoritative(f.server.checkpointAt(30)!,1);next(f);
 expect(f.pilot.presentationTick('a')).toBe(32);expect((f.pilot as any).remoteRecovery.metrics.lastAbort).toEqual({reason:'missing-history',head:32,source:11,sourceAvailable:false});
});
it('does not preserve newly retired guessed frames when authority disagrees',()=>{
 const f=beginFall(),anchor=f.server.checkpointAt(30)!;anchor.simulation.data.state.players.a!.percent=5;f.client.reconcileAuthoritative(anchor,1);
 expect(f.client.presentationPlayersAt(11)).toBeUndefined();expect(f.client.presentationHistoryStatus().frames).toBe(0);expect(next(f).players.get('a')!.percent).toBe(5);expect(f.pilot.presentationTick('a')).toBe(32);
});
it('keeps live local proximity priority even when verified retired states are available',()=>{
 const f=beginFall();f.client.reconcileAuthoritative(f.server.checkpointAt(30)!,1);expect(f.client.presentationPlayersAt(11)).toBeDefined();
 const anchor=f.server.checkpointAt(31)!;anchor.simulation.data.state.players.observer!.x=240;f.client.reconcileAuthoritative(anchor,2);const shown=next(f);
 expect(f.pilot.presentationTick('a')).toBe(32);expect(shown.players.get('observer')!.x).toBe(240);expect((f.pilot as any).remoteRecovery.metrics.lastAbort.reason).toBe('live-interaction-or-stock');
});
it('detaches view history, enforces its24-tick bound and clears it on lifecycle reset',()=>{
 const f=beginFall();f.client.reconcileAuthoritative(f.server.checkpointAt(30)!,1);const copy=f.client.presentationPlayersAt(11)!;copy.a!.percent=999;
 expect(f.client.presentationPlayersAt(11)!.a!.percent).toBe(0);expect(f.client.checkpointAt(11)).toBeUndefined();expect(()=>f.client.requestPresentationHistory(6)).toThrow('presentation');
 expect(()=>f.client.requestPresentationHistory(32)).toThrow('presentation');const checkpoint=checkpointFingerprint(f.client.checkpoint());(f.pilot as any).clearPresentation();expect(f.client.presentationHistoryStatus().frames).toBe(0);expect(f.client.presentationPlayersAt(11)).toBeUndefined();expect(checkpointFingerprint(f.client.checkpoint())).toBe(checkpoint);
});
it('archives freshly replayed pending input history only after it matches authority',()=>{
 const f=fixture();f.pilot.renderState();for(let t=1;t<=21;t++)f.client.submit('a',input('a',t));for(const id of ['b','observer'])f.client.submit(id,input(id,31));f.client.reconcileInputs();f.client.advance();f.pilot.renderState();expect(f.pilot.presentationTick('a')).toBe(10);
 for(let t=22;t<=31;t++)f.client.submit('a',input('a',t));const r=f.client.reconcileAuthoritative(f.server.checkpointAt(30)!,1);expect(r.reused).toBeUndefined();expect(r.replayedTicks).toBeLessThanOrEqual(60);
 expect(f.client.presentationPlayersAt(22)).toEqual(f.server.checkpointAt(22)!.simulation.data.state.players);expect(next(f).players.get('a')!.y).toBeLessThan(330);expect(f.pilot.presentationTick('a')).toBe(11);
});

it('keeps a late guard visible when its relay and matching authority arrive before the next render',()=>{
 const e=new GameEngine({playerIds:ids}),cp=e.createCheckpoint();for(const [id,p]of Object.entries(cp.data.state.players))Object.assign(p,{x:id==='a'?600:id==='b'?120:100,y:472,state:'IDLE',stateFrame:0,isGrounded:true,isInvincible:false,invincibilityFrames:0,respawnTimer:0,vx:0,vy:0});
 const server=new RollbackMatch(cp,'one',120,60,6,true),client=new RollbackMatch(cp,'one',120,60,6,true);
 const command=(id:string,tick:number)=>({version:2 as const,epoch:'one',playerId:id,tick,seq:tick-1,input:{playerId:id,tick,seq:tick-1,held:id==='a'&&tick>=10&&tick<19?64:0,pressed:id==='a'&&tick===10?64:0,released:id==='a'&&tick===19?64:0}});
 for(let t=1;t<=80;t++){for(const id of ids)server.submit(id,command(id,t));server.advance();if(t<=30){for(const id of ['b','observer'])client.submit(id,command(id,t));client.advance();}}
 const pilot=new CanonicalClientPilot({on:()=>{}} as any,{playerId:()=> 'observer',nextSeq:()=>0,setSeq:()=>{},adopt:()=>{},reset:()=>{}} as any);Object.assign(pilot,{model:client,committed:client.snapshot(),mode:'canonical',offer:{epoch:'one'}});pilot.renderState();
 for(let t=1;t<=30;t++)(pilot as any).command(encode(command('a',t)));expect(client.reconcileAuthoritative(server.checkpointAt(29)!,1).status).toBe('replayed');
 expect(client.checkpointAt(10)).toBeUndefined();const shown=pilot.renderState()!;expect(pilot.presentationTick('a')).toBe(10);expect(shown.players.get('a')!.state).toBe('SHIELD');expect(shown.players.get('observer')!.x).toBe(100);expect(shown.players.get('b')!.x).toBe(120);expect(pilot.presentationTick('b')).toBe(client.tick);expect(pilot.presentationPositionTick('a')).toBe(client.tick);
 for(let t=31;t<=80;t++){for(const id of ids)client.submit(id,command(id,t));client.reconcileInputs();client.advance();if(t%5===0)client.reconcileAuthoritative(server.checkpointAt(t-1)!,t);pilot.renderState();}
 expect((pilot as any).guardPlayback.metrics.guards).toBe(1);expect((pilot as any).remoteRecovery.metrics.aborts).toBe(0);expect(pilot.presentationTick('a')).toBe(80);expect(checkpointFingerprint(client.checkpoint())).toBe(checkpointFingerprint(server.checkpoint()));
});
