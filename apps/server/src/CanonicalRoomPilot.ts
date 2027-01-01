import {CanonicalServerAuthority} from './CanonicalServerAuthority.js';
import {encode} from '@msgpack/msgpack';
import type {Server,Socket} from 'socket.io';
import {encodeCheckpoint,encodeCheckpointGraph} from '@smash/engine';
import {CanonicalInputTransport} from './CanonicalInputTransport.js';
import type {MatchSession} from './MatchSession.js';

/** Explicit server-test opt-in. Not enabled by the production application entry. */
export class CanonicalRoomPilot{
  private readonly transport:CanonicalInputTransport;
  private timer:ReturnType<typeof setTimeout>|undefined;
  private disposed=false;
  private menuPaused=false;
  private authorityRevision=0;
  private authority:CanonicalServerAuthority|undefined;
  private lastAnchorTick=-6;
  constructor(private readonly session:MatchSession,private readonly io:Server,private readonly code:string,
    private readonly players:readonly string[],private readonly timeoutMs=3000){
    session.pause();
    this.transport=new CanonicalInputTransport(players,()=> (this.authority?.logicalTick??session.canonicalCheckpoint().data.tick)+1,{
      onReady:()=>{if(!this.disposed&&!this.menuPaused){this.ensureAuthority();this.clearTimer();this.publishAuthority();session.resume();}},
      commandPolicy:command=>this.ensureAuthority().policy(command),
      onCommand:command=>{const result=this.ensureAuthority().receive(command.playerId,command);if(result!=='accepted'&&result!=='duplicate')throw Error('Authority/transport input mismatch');io.to(code).emit('canonical:command',encode(command,{ignoreUndefined:true}));},
      onResync:()=>this.publishAuthority(),
      onCorrection:()=>{},
      onSuspend:()=>{if(!this.disposed){this.authority=undefined;session.pause();if(!this.menuPaused)this.armTimeout();}},
    });
    session.setCanonicalInputSource(tick=>this.transport.consume(tick),()=>{const checkpoint=session.canonicalCheckpoint(),tick=checkpoint.data.tick;if(checkpoint.data.state.matchPhase==='result')this.publishAuthority(checkpoint);else if(tick-this.lastAnchorTick>=6)this.publishAuthority();});
    session.setCanonicalDriver(()=>{
      const authority=this.ensureAuthority();this.transport.consume(authority.logicalTick+1);
      const frame=authority.step();
      for(const output of frame.events)io.to(code).emit('canonical:events',encode({version:2,epoch:this.transport.epochId,...output}));
      return frame;
    });
    this.armTimeout();
  }
  /** Whole-roster readiness for this epoch; never suppress paused/fallback/sync paths. */
  get readyForSnapshots():boolean{return !this.disposed&&!this.menuPaused&&this.transport.ready;}
  private ensureAuthority():CanonicalServerAuthority{return this.authority??=new CanonicalServerAuthority(this.session.canonicalCheckpoint(),this.transport.epochId);}
  attach(socket:Socket,owner:string):void{
    if(this.disposed)return;
    this.transport.attach(socket,owner);
    socket.emit('canonical:checkpoint',{checkpoint:encodeCheckpoint(this.session.canonicalCheckpoint())});
  }
  pause():void{if(this.disposed){this.session.pause();return;}this.menuPaused=true;this.clearTimer();this.session.pause();this.transport.pause();}
  resume():void{
    if(this.disposed){this.session.resume();return;}
    this.menuPaused=false;this.session.pause();this.transport.resume();this.checkpoint();this.armTimeout();
  }
  reconnect(socket:Socket,owner:string):void{if(this.disposed)return;this.attach(socket,owner);if(!this.menuPaused)this.resume();}
  private publishAuthority(final?:ReturnType<MatchSession['canonicalCheckpoint']>):void{
    if(this.disposed||!this.transport.ready)return;
    const base=this.ensureAuthority().anchor();
    // Forfeit mutates the session's trusted engine directly. Preserve its final
    // state as well as ordinary canonical KOs, before fallback/disposal/game:over.
    const anchor=final?{...base,simulation:final}:base;
    const packet=encode({version:2,epoch:this.transport.epochId,revision:++this.authorityRevision,outputPolicy:'per-tick',graph:encodeCheckpointGraph(anchor)});
    if(packet.byteLength>512*1024){this.dispose('anchor-size');return;}
    this.lastAnchorTick=anchor.simulation.data.tick;this.io.to(this.code).emit('canonical:authority',packet);
  }
  private checkpoint():void{this.io.to(this.code).emit('canonical:checkpoint',{checkpoint:encodeCheckpoint(this.session.canonicalCheckpoint())});}
  private clearTimer():void{if(this.timer)clearTimeout(this.timer);this.timer=undefined;}
  private armTimeout():void{this.clearTimer();this.timer=setTimeout(()=>this.dispose('negotiation-timeout'),this.timeoutMs);this.timer.unref();}
  dispose(reason='closed'):void{
    if(this.disposed)return;this.disposed=true;this.clearTimer();this.transport.dispose();
    this.session.setCanonicalDriver(undefined);this.authority=undefined;
    this.session.setCanonicalInputSource(undefined);
    this.io.to(this.code).emit('canonical:fallback',{mode:'legacy',reason});
    if(!this.menuPaused)this.session.resume();
  }
}
