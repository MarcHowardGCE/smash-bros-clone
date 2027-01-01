import {decode} from '@msgpack/msgpack';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import type {Socket} from 'socket.io';
import {TickInputScheduler,parseTickCommand,type TickCommand,type CommandResult,type InputEpochOffer} from '@smash/engine';

type Ack=(response:unknown)=>void;
/** Canonical transport, wired only through the explicit createApp pilot option.
 * attach() requires a player identity already authenticated by room membership.
 * The caller must hold the simulation at a checkpoint boundary during negotiation.
 */
export class CanonicalInputTransport{
  private readonly bindings=new Map<Socket,(()=>void)[]>();
  private disposed=false;
  private generation=0;
  private epoch=randomUUID();
  private startTick:number;
  private paused=false;
  private readonly sockets=new Map<string,Socket>();
  private readonly offers=new Map<string,InputEpochOffer>();
  private readonly initialCommands=new Map<string,TickCommand[]>();
  private readonly accepted=new Set<string>();
  private readonly highSeq=new Map<string,number>();
  private scheduler:TickInputScheduler|undefined;
  constructor(private readonly players:readonly string[],private readonly currentTick:()=>number,private readonly hooks:{onReady?:()=>void;onSuspend?:()=>void;onCorrection?:(tick:number)=>void;onCommand?:(command:TickCommand)=>void;onResync?:()=>void;commandPolicy?:(command:TickCommand)=>CommandResult|undefined}={}){
    this.players=[...players];if(!players.length||players.length>4||new Set(players).size!==players.length)throw Error('Invalid roster');
    this.startTick=currentTick();
    for(const id of players)this.highSeq.set(id,-1);
  }
  get epochId():string{return this.epoch;}
  heldHistory(){return this.scheduler?.heldHistory()??new Map();}
  get ready():boolean{return !this.paused&&this.accepted.size===this.players.length&&!!this.scheduler;}
  attach(socket:Socket,owner:string):void{
    if(this.disposed)throw Error('Disposed transport');
    if(!this.players.includes(owner))throw Error('Unauthenticated roster identity');
    const existing=this.sockets.get(owner);if(existing===socket)return;
    if(existing)this.rotate(true);
    this.sockets.set(owner,socket);
    const active=()=>this.sockets.get(owner)===socket;
    const removals:(()=>void)[]=[];this.bindings.set(socket,removals);
    const handle=(event:string,fn:(data:any)=>unknown)=>{
      const listener=(data:unknown,ack?:Ack)=>{
        if(typeof ack!=='function'&&event!=='canonical:input')return;
        if(!active()||this.disposed){if(typeof ack==='function')ack({ok:false,error:'stale-binding'});return;}
        const result=fn(data);if(typeof ack==='function')ack(result);
      };
      socket.on(event,listener);removals.push(()=>socket.off(event,listener));
    };
    handle('canonical:hello',data=>{
      if(this.paused)return {ok:false,error:'paused'};
      if(!data||data.version!==2||Object.keys(data).some(k=>!['version','nextSeq'].includes(k)))return {ok:false,error:'unsupported'};
      const minimum=(this.highSeq.get(owner)??-1)+1;
      const requested=data.nextSeq??minimum;
      if(!Number.isSafeInteger(requested)||requested<minimum||requested>minimum+4096)return {ok:false,error:'sequence-baseline'};
      const previous=this.offers.get(owner);
      if(previous)return {ok:true,offer:previous};
      const offer:InputEpochOffer={version:2,epoch:this.epoch,generation:this.generation,playerId:owner,tickRate:60,startTick:this.startTick,nextSeq:requested};
      this.offers.set(owner,offer);return {ok:true,offer};
    });
    handle('canonical:ready',data=>{
      if(this.paused||!this.matches(data)||!this.offers.has(owner))return {ok:false,error:'epoch'};
      if(data.initialCommands!==undefined){
        const bytes=data.initialCommands instanceof Uint8Array?data.initialCommands:undefined;
        if(!bytes||bytes.byteLength>4096)return {ok:false,error:'initial-input'};
        let initial:unknown;try{initial=decode(bytes);}catch{return {ok:false,error:'initial-input'};}
        const offer=this.offers.get(owner)!;
        if(!Array.isArray(initial)||initial.length!==4)return {ok:false,error:'initial-input'};
        const commands=initial.map(parseTickCommand);
        if(commands.some((c,i)=>!c||c.playerId!==owner||c.epoch!==this.epoch||c.tick!==offer.startTick+i||c.seq!==offer.nextSeq+i||c.input.held||c.input.pressed||c.input.released))return {ok:false,error:'initial-input'};
        this.initialCommands.set(owner,commands as TickCommand[]);
      }
      this.accepted.add(owner);
      if(this.accepted.size===this.players.length&&!this.scheduler){
        const baselines=Object.fromEntries([...this.offers].map(([id,o])=>[id,{tick:o.startTick,seq:o.nextSeq}]));
        this.scheduler=new TickInputScheduler(this.epoch,this.players,this.startTick,6,baselines);
        for(const [id,commands]of this.initialCommands)for(const command of commands){
          if(this.scheduler.receive(id,command)!=='accepted')throw Error('Invalid startup timeline');
          this.highSeq.set(id,command.seq);this.hooks.onCommand?.(command);
        }
        this.hooks.onReady?.();
      }
      return {ok:true,ready:this.ready};
    });
    handle('canonical:input',payload=>{
      const bytes=payload instanceof ArrayBuffer?new Uint8Array(payload):payload instanceof Uint8Array?payload:undefined;
      if(!bytes||bytes.byteLength>4096)return {ok:false,result:'invalid'};
      let data:any;try{data=decode(bytes);}catch{return {ok:false,result:'invalid'};}
      if(!this.ready)return {ok:false,error:'not-ready'};
      const parsed=parseTickCommand(data);
      if(!parsed||parsed.playerId!==owner||parsed.epoch!==this.epoch)return {ok:false,result:'invalid'};
      const rejection=this.hooks.commandPolicy?.(parsed);if(rejection)return {ok:false,result:rejection,serverTick:this.currentTick()};
      const result=this.scheduler!.receive(owner,data);
      if(result==='accepted'){this.highSeq.set(owner,Math.max(this.highSeq.get(owner)??-1,data.seq));this.hooks.onCommand?.(this.scheduler!.getCommand(owner,data.tick)!);if(this.hooks.onCorrection){const correction=this.scheduler!.drainCorrectionTick();if(correction!==undefined)this.hooks.onCorrection(correction);}}
      return {ok:result==='accepted'||result==='duplicate',result,serverTick:this.currentTick()};
    });
    let lastResync=-Infinity;
    handle('canonical:resync',data=>{if(!this.ready||!this.matches(data))return {ok:false};const now=performance.now();if(now-lastResync<250)return {ok:false};lastResync=now;this.hooks.onResync?.();return {ok:true};});
    handle('canonical:probe',data=>{
      const received=performance.now();
      if(!this.ready||!this.matches(data)||typeof data.id!=='string'||data.id.length>128)return {ok:false,error:'probe'};
      const serverTick=this.currentTick();
      return {ok:true,id:data.id,epoch:this.epoch,generation:this.generation,serverTick,serverProcessingMs:performance.now()-received};
    });
    const disconnect=()=>{if(active()){this.sockets.delete(owner);this.rotate(true);}for(const remove of removals)remove();this.bindings.delete(socket);};
    socket.on('disconnect',disconnect);removals.push(()=>socket.off('disconnect',disconnect));
  }
  private matches(data:any):boolean{return !!data&&data.epoch===this.epoch&&data.generation===this.generation;}
  private rotate(paused:boolean):void{
    this.generation++;this.epoch=randomUUID();this.paused=paused;this.startTick=this.currentTick();
    this.offers.clear();this.initialCommands.clear();this.accepted.clear();this.scheduler=undefined;
    if(paused)this.hooks.onSuspend?.();
    for(const socket of this.sockets.values())socket.emit('canonical:epoch',{generation:this.generation,paused});
  }
  dispose():void{this.disposed=true;for(const removals of this.bindings.values())for(const remove of removals)remove();this.bindings.clear();this.sockets.clear();this.offers.clear();this.accepted.clear();this.scheduler=undefined;}
  pause():void{if(!this.paused)this.rotate(true);}
  resume():void{if(this.paused)this.rotate(false);}
  consume(tick:number){if(!this.ready)throw Error('Canonical handshake incomplete');return this.scheduler!.consume(tick);}
  drainCorrectionTick(){return this.scheduler?.drainCorrectionTick();}
}
