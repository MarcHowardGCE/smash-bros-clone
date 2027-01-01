import{GameEngine}from'@smash/engine/simulation';
import {encode}from'@msgpack/msgpack';
import {createApp}from'./createApp.js';
import {io,type Socket}from'socket.io-client';
import type{AddressInfo}from'node:net';
import{CanonicalInputClock,decodeCheckpoint,decodeCheckpointGraph}from'@smash/engine';
import{decode}from'@msgpack/msgpack';
import{it,expect}from'vitest';
function event(socket:Socket,name:string,predicate:(data:any)=>boolean=()=>true):Promise<any>{return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{socket.off(name,handler);reject(Error('Timed out: '+name));},7000);const handler=(data:any)=>{if(!predicate(data))return;clearTimeout(timer);socket.off(name,handler);resolve(data);};socket.on(name,handler);});}
function ack(socket:Socket,name:string,...args:unknown[]):Promise<any>{return new Promise((resolve,reject)=>socket.timeout(3000).emit(name,...(name==='canonical:input'?[encode(args[0])]:args),(error:Error|null,data:unknown)=>error?reject(error):resolve(data)));}
async function start(count:number,timeout=2000){
 const app=createApp({canonicalInputPilot:true,canonicalTimeoutMs:timeout});
 await new Promise<void>(resolve=>app.httpServer.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+(app.httpServer.address()as AddressInfo).port,clients:Socket[]=[];
 async function connect(){const s=io(url,{transports:['websocket'],reconnection:false});clients.push(s);await event(s,'connect');return s;}
 for(let i=0;i<count;i++)await connect();
 const host=clients[0]!,credentials=[await ack(host,'room:create')],code=credentials[0].roomCode;
 for(const peer of clients.slice(1))credentials.push(await ack(peer,'room:join',code));
 const selecting=event(host,'room:characterSelectStart');for(const c of clients)c.emit('player:ready',code);await selecting;
 for(const c of clients)await ack(c,'character:confirm',code);
 const preparation=event(host,'room:selectionState',d=>!!d.preparation);await ack(host,'stage:confirm',code);const id=(await preparation).preparation.id;
 const checkpoint=event(host,'canonical:checkpoint');
 for(const c of clients)await ack(c,'stage:prepared',code,id);
 const initial=await checkpoint;
 async function negotiate(peers=clients){const offers=[];for(const c of peers){const result=await ack(c,'canonical:hello',{version:2});expect(result.ok).toBe(true);offers.push(result.offer);}for(let i=0;i<peers.length;i++)expect((await ack(peers[i]!,'canonical:ready',offers[i])).ok).toBe(true);return offers;}
 return {...app,clients,host,credentials,code,initial,connect,negotiate,close:async()=>{for(const c of clients)c.disconnect();await new Promise<void>(resolve=>app.io.close(()=>resolve()));}};
}
it.each([2,3,4])('runs the opt-in pilot through authenticated %i-player rooms and canonical engine ticks',async count=>{
 const f=await start(count);try{
  const checkpoint=decodeCheckpoint(f.initial.checkpoint)as any,offers=await f.negotiate();
  expect(offers[0].startTick).toBe(checkpoint.data.tick+1);
  const clocks=offers.map(o=>{const c=new CanonicalInputClock(o.playerId);c.begin(o);return c;});
  const confirmed=event(f.host,'canonical:authority',data=>{const anchor=decodeCheckpointGraph((decode(data)as any).graph)as any;return anchor.held.get(offers[0].playerId)?.input.seq>=2;});
  for(let t=0;t<6;t++)for(let i=0;i<count;i++)expect((await ack(f.clients[i]!,'canonical:input',clocks[i]!.next({held:2,pressed:t===0?2:0,released:0}))).ok).toBe(true);
  const state=decodeCheckpointGraph((decode(await confirmed)as any).graph)as any;expect(state.simulation.data.tick).toBeGreaterThanOrEqual(offers[0].startTick);
  const paused=event(f.host,'game:paused');f.host.emit('game:pause');await paused;
  expect((await ack(f.host,'canonical:hello',{version:2})).error).toBe('paused');
  const handoff=event(f.host,'canonical:checkpoint');f.host.emit('game:resume');await handoff;
  const resumed=await f.negotiate();expect(resumed[0].epoch).not.toBe(offers[0].epoch);
  expect((await ack(f.host,'canonical:input',{version:2,epoch:offers[0].epoch,playerId:offers[0].playerId,tick:resumed[0].startTick,seq:6,input:{tick:resumed[0].startTick,seq:6,playerId:offers[0].playerId,held:0,pressed:0,released:0}})).ok).toBe(false);
 }finally{await f.close();}
},20000);
it('validates real rejoin credentials, rebases the pilot and handles confirmed leave',async()=>{
 const f=await start(2);try{
  await f.negotiate();const disconnected=event(f.host,'room:playerDisconnected');f.clients[1]!.disconnect();await disconnected;
  const replacement=await f.connect(),credential=f.credentials[1];
  expect((await ack(replacement,'room:rejoin',{roomCode:f.code,playerId:credential.playerId,rejoinToken:'0'.repeat(64)})).ok).toBe(false);
  const checkpoint=event(replacement,'canonical:checkpoint');expect((await ack(replacement,'room:rejoin',{roomCode:f.code,playerId:credential.playerId,rejoinToken:credential.rejoinToken})).ok).toBe(true);await checkpoint;
  await f.negotiate([f.host,replacement]);
  const left=event(f.host,'room:playerLeft'),over=event(f.host,'game:over');replacement.emit('room:leave');expect((await left).playerId).toBe(credential.playerId);expect((await over).winnerId).toBe(f.credentials[0].playerId);
  expect(f.roomManager.getRoomBySocketId(replacement.id!)?.playerId).toBeUndefined();
 }finally{await f.close();}
},20000);
it('times out an incomplete handshake into legacy mode and still supports pause/resume',async()=>{
 const f=await start(2,100);try{
  const fallback=await event(f.host,'canonical:fallback');expect(fallback).toMatchObject({mode:'legacy',reason:'negotiation-timeout'});
  expect(f.io.sockets.sockets.get(f.host.id!)!.listenerCount('canonical:hello')).toBe(0);
  const state=await event(f.host,'game:state');expect((decode(state)as any).tick).toBeGreaterThan(0);
  const paused=event(f.host,'game:paused');f.host.emit('game:pause');await paused;
  const resumed=event(f.host,'game:resumed');f.host.emit('game:resume');await resumed;
 }finally{await f.close();}
},15000);

it('replays in-window late input without abandoning canonical mode',async()=>{
 const f=await start(2);try{const offers=await f.negotiate(),offer=offers[0];let probe;
 for(let i=0;i<20;i++){probe=await ack(f.host,'canonical:probe',{id:'timing',epoch:offer.epoch,generation:offer.generation});if(probe.serverTick>=offer.startTick+3)break;await new Promise(resolve=>setTimeout(resolve,10));}
 const tick=probe.serverTick-2,seq=offer.nextSeq+tick-offer.startTick;
 const packet={version:2,epoch:offer.epoch,playerId:offer.playerId,tick,seq,input:{playerId:offer.playerId,tick,seq,held:2,pressed:2,released:0}};
 expect((await ack(f.host,'canonical:input',packet)).result).toBe('accepted');
 await event(f.host,'canonical:authority',data=>(decodeCheckpointGraph((decode(data)as any).graph)as any).held.get(offer.playerId)?.input.seq>=seq);
 expect((await ack(f.host,'canonical:probe',{id:'still-canonical',epoch:offer.epoch,generation:offer.generation})).ok).toBe(true);
 }finally{await f.close();}
},15000);
it('relays validated commands and complete revisioned binary anchors to authenticated peers',async()=>{
 const f=await start(2);try{const offers=await f.negotiate();const first=decode(await event(f.host,'canonical:authority'))as any;const anchor=decodeCheckpointGraph(first.graph)as any;expect(first.outputPolicy).toBe('per-tick');expect(anchor.held).toBeInstanceOf(Map);expect(anchor.simulation.data.hitEvents).toEqual([]);
 const engine=new GameEngine({playerIds:Object.keys(anchor.simulation.data.state.players)});engine.restoreCheckpoint(anchor.simulation);
 const probe=await ack(f.host,'canonical:probe',{id:'relay-clock',epoch:offers[0].epoch,generation:offers[0].generation});const tick=probe.serverTick,seq=offers[0].nextSeq+tick-offers[0].startTick;const command={version:2,epoch:offers[0].epoch,playerId:offers[0].playerId,tick,seq,input:{playerId:offers[0].playerId,tick,seq,held:2,pressed:0,released:0}};const relayed=event(f.clients[1]!,'canonical:command');expect((await ack(f.host,'canonical:input',command)).ok).toBe(true);expect(decode(await relayed)).toMatchObject({epoch:offers[0].epoch,playerId:offers[0].playerId,tick:command!.tick});
 const refreshed=event(f.host,'canonical:authority');expect((await ack(f.host,'canonical:resync',{epoch:offers[0].epoch,generation:offers[0].generation})).ok).toBe(true);expect((decode(await refreshed)as any).revision).toBeGreaterThan(first.revision);expect((await ack(f.host,'canonical:resync',{epoch:offers[0].epoch,generation:offers[0].generation})).ok).toBe(false);
 }finally{await f.close();}
},15000);

it('publishes settled forfeit result authority before closed fallback and game over',async()=>{
 const f=await start(2);try{await f.negotiate();await event(f.host,'canonical:authority');const order:{name:string;data:any}[]=[];
 f.host.on('canonical:authority',bytes=>{const packet=decode(bytes) as any,anchor=decodeCheckpointGraph(packet.graph) as any;if(anchor.simulation.data.state.matchPhase==='result')order.push({name:'result-anchor',data:anchor});});
 f.host.on('canonical:fallback',data=>order.push({name:'fallback',data}));f.host.on('game:over',data=>order.push({name:'over',data}));
 const over=event(f.host,'game:over');f.clients[1]!.emit('room:leave');await over;
 expect(order.map(x=>x.name)).toEqual(['result-anchor','fallback','over']);const final=order[0]!.data;
 expect(final.simulation.data.state.winnerId).toBe(f.credentials[0].playerId);expect(final.simulation.data.state.players[f.credentials[1].playerId].stocks).toBe(0);expect(final.simulation.data.hitEvents).toEqual([]);
 new GameEngine({playerIds:Object.keys(final.simulation.data.state.players)}).restoreCheckpoint(final.simulation);
 }finally{await f.close();}
},15000);

it('sends no routine raw packets once the whole canonical room is ready',async()=>{
 const f=await start(2);try{await f.negotiate();await event(f.host,'canonical:authority');let raw=0;const listener=()=>raw++;f.host.on('game:state',listener);
 await new Promise(r=>setTimeout(r,400));expect(raw).toBe(0);f.host.off('game:state',listener);
 }finally{await f.close();}
},15000);
it.each([3,4])('restores raw legacy delivery after a non-final departure from %i players',async count=>{
 const f=await start(count);try{await f.negotiate();await event(f.host,'canonical:authority');const id=f.credentials[count-1].playerId;
 const fallback=event(f.host,'canonical:fallback'),raw=event(f.host,'game:state',data=>{const s=decode(data)as any;return s.matchPhase==='match'&&s.players[id]?.stocks===0;});
 f.clients[count-1]!.emit('room:leave');expect((await fallback).reason).toBe('roster-change');const state=decode(await raw)as any;expect(state.matchPhase).toBe('match');expect(Object.values(state.players).filter((p:any)=>p.stocks>0)).toHaveLength(count-1);
 }finally{await f.close();}
},15000);
it('retains a raw final result when a paused canonical room cannot publish ready authority',async()=>{
 const f=await start(2);try{await f.negotiate();const paused=event(f.host,'game:paused');f.host.emit('game:pause');await paused;
 const raw=event(f.host,'game:state',data=>(decode(data)as any).matchPhase==='result'),over=event(f.host,'game:over');f.clients[1]!.emit('room:leave');expect((decode(await raw)as any).winnerId).toBe(f.credentials[0].playerId);expect((await over).winnerId).toBe(f.credentials[0].playerId);
 }finally{await f.close();}
},15000);

it('syncs non-final paused survivors after roster fallback without requiring resume',async()=>{
 const f=await start(3);try{await f.negotiate();const paused=event(f.host,'game:paused');f.host.emit('game:pause');await paused;let fellBack=false;f.host.on('canonical:fallback',()=>fellBack=true);
 const id=f.credentials[2].playerId,raw=event(f.host,'game:state',data=>{const s=decode(data)as any;return fellBack&&s.matchPhase==='match'&&s.players[id].stocks===0;});f.clients[2]!.emit('room:leave');const s=decode(await raw)as any;expect(s.players[id].stocks).toBe(0);
 }finally{await f.close();}
},15000);
