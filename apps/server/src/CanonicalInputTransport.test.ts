import {encode}from'@msgpack/msgpack';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {Server} from 'socket.io';
import {io,type Socket} from 'socket.io-client';
import {it,expect} from 'vitest';
import {CanonicalInputClock,type InputEpochOffer} from '@smash/engine';
import {CanonicalInputTransport} from './CanonicalInputTransport.js';
const ack=(socket:Socket,event:string,data:unknown)=>new Promise<any>((resolve,reject)=>socket.timeout(2000).emit(event,event==='canonical:input'?encode(data):data,(error:Error|null,result:unknown)=>error?reject(error):resolve(result)));
async function fixture(count:number){
 const http=createServer(),server=new Server(http,{transports:['websocket']}),players=['a','b','c','d'].slice(0,count);
 let tick=10;const adapter=new CanonicalInputTransport(players,()=>tick);
 server.use((socket,next)=>players.includes(socket.handshake.auth.token)?next():next(new Error('unauthorized')));
 server.on('connection',socket=>adapter.attach(socket,socket.handshake.auth.token));
 await new Promise<void>(resolve=>http.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+(http.address() as AddressInfo).port,clients:Socket[]=[];
 async function connect(owner:string){const socket=io(url,{transports:['websocket'],auth:{token:owner},reconnection:false});clients.push(socket);await new Promise<void>((resolve,reject)=>{socket.once('connect',()=>resolve());socket.once('connect_error',reject);});return socket;}
 for(const id of players)await connect(id);
 return {adapter,players,clients,connect,setTick:(value:number)=>tick=value,close:async()=>{for(const c of clients)c.disconnect();await new Promise<void>(resolve=>server.close(()=>resolve()));}};
}
async function negotiate(clients:Socket[],nextSeq=0){
 const offers:InputEpochOffer[]=[];
 for(const socket of clients){const result=await ack(socket,'canonical:hello',{version:2,nextSeq});expect(result.ok).toBe(true);offers.push(result.offer);}
 for(let i=0;i<clients.length;i++)expect((await ack(clients[i]!,'canonical:ready',offers[i])).ok).toBe(true);
 return offers;
}
it.each([2,3,4])('negotiates %i real WebSocket clients and rejects impersonation and stale epochs',async count=>{
 const f=await fixture(count);try{
  expect((await ack(f.clients[0]!,'canonical:hello',{version:1})).ok).toBe(false);
  const offers=await negotiate(f.clients),clocks=offers.map(o=>{const c=new CanonicalInputClock(o.playerId);c.begin(o);return c;});
  expect(f.adapter.ready).toBe(true);
  const commands=clocks.map(c=>c.next({held:0,pressed:0,released:0}));
  expect((await ack(f.clients[0]!,'canonical:input',commands[1])).result).toBe('invalid');
  for(let i=0;i<count;i++)expect((await ack(f.clients[i]!,'canonical:input',commands[i])).result).toBe('accepted');
  expect((await ack(f.clients[0]!,'canonical:input',commands[0])).result).toBe('duplicate');
  for(const value of f.adapter.consume(10).values())expect(value.predicted).toBe(false);f.setTick(11);
  const reply=await ack(f.clients[0]!,'canonical:probe',{id:'one',epoch:offers[0]!.epoch,generation:offers[0]!.generation});
  expect(reply).toMatchObject({ok:true,id:'one',serverTick:11});expect(reply.serverProcessingMs).toBeGreaterThanOrEqual(0);
  f.adapter.pause();clocks.forEach(c=>c.suspend());
  expect((await ack(f.clients[0]!,'canonical:input',commands[0])).error).toBe('not-ready');
  expect((await ack(f.clients[0]!,'canonical:hello',{version:2})).error).toBe('paused');
  expect(()=>f.adapter.consume(11)).toThrow();f.adapter.resume();
  const resumed=await negotiate(f.clients,1);
  expect(resumed[0]!.epoch).not.toBe(offers[0]!.epoch);expect(resumed[0]!.generation).toBeGreaterThan(offers[0]!.generation);
  expect((await ack(f.clients[0]!,'canonical:input',commands[0])).result).toBe('invalid');
  clocks.forEach((c,i)=>c.begin(resumed[i]!));
  for(let i=0;i<count;i++)expect((await ack(f.clients[i]!,'canonical:input',clocks[i]!.next({held:0,pressed:0,released:0}))).ok).toBe(true);
  expect(f.adapter.consume(11).get('a')!.input.seq).toBe(1);
 }finally{await f.close();}
});
it('requires renegotiation after an authenticated replacement connection',async()=>{
 const f=await fixture(2);try{
  const old=await negotiate(f.clients);
  const replacement=await f.connect('a');expect(f.adapter.ready).toBe(false);
  expect((await ack(f.clients[0]!,'canonical:ready',old[0])).error).toBe('stale-binding');
  f.adapter.resume();const offers=await negotiate([replacement,f.clients[1]!]);expect(offers[0]!.epoch).not.toBe(old[0]!.epoch);
  expect(f.adapter.ready).toBe(true);
 }finally{await f.close();}
});

it('rejects raw objects, oversized input and malformed MessagePack without poisoning the stream',async()=>{
 const f=await fixture(2);try{const offers=await negotiate(f.clients);
 const raw=(data:unknown)=>new Promise<any>((resolve,reject)=>f.clients[0]!.timeout(2000).emit('canonical:input',data,(error:Error|null,result:unknown)=>error?reject(error):resolve(result)));
 for(const value of [{},new Uint8Array(4097),new Uint8Array([0xc1])])expect(await raw(value)).toMatchObject({ok:false,result:'invalid'});
 const c=new CanonicalInputClock(offers[0]!.playerId);c.begin(offers[0]!);expect((await ack(f.clients[0]!,'canonical:input',c.next({held:0,pressed:0,released:0}))).ok).toBe(true);
 }finally{await f.close();}
});

it('processes fire-and-forget canonical input without requiring an ack callback',async()=>{
 const f=await fixture(2);try{const offers=await negotiate(f.clients);const c=new CanonicalInputClock(offers[0]!.playerId);c.begin(offers[0]!);f.clients[0]!.emit('canonical:input',encode(c.next({held:2,pressed:2,released:0})));
 await ack(f.clients[0]!,'canonical:probe',{id:'barrier',epoch:offers[0]!.epoch,generation:offers[0]!.generation});expect(f.adapter.consume(10).get('a')).toMatchObject({predicted:false,input:{held:2,pressed:2}});
 }finally{await f.close();}
});

it('reports the server receipt tick on authenticated input outcomes without changing validation',async()=>{
 const f=await fixture(2);try{const offers=await negotiate(f.clients),clock=new CanonicalInputClock('a');clock.begin(offers[0]!);const command=clock.next({held:2,pressed:2,released:0});
 expect(await ack(f.clients[0]!,'canonical:input',command)).toMatchObject({ok:true,result:'accepted',serverTick:10});
 f.setTick(15);expect(await ack(f.clients[0]!,'canonical:input',command)).toMatchObject({ok:true,result:'duplicate',serverTick:15});
 clock.advanceTo(1000);expect(await ack(f.clients[0]!,'canonical:input',clock.next({held:0,pressed:0,released:2}))).toMatchObject({ok:false,result:'too-future',serverTick:15});
 const invalid=await ack(f.clients[1]!,'canonical:input',command);expect(invalid.result).toBe('invalid');expect(invalid.serverTick).toBeUndefined();
 }finally{await f.close();}
});
