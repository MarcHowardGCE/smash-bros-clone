import {AttackFreezePresentation} from './AttackFreezePresentation.js';
import {observeReceiptClock} from './CanonicalReceiptClock.js';
import {GuardPlayback} from './GuardPlayback.js';
import {RemoteRecovery} from './RemoteRecovery.js';
import {PredictedImpacts,type ImpactCue} from './PredictedImpacts.js';
import {RemotePresentation} from './RemotePresentation.js';
import {InputTransitReserve} from './InputTransitReserve.js';
import {CanonicalCommandRetry} from './CanonicalCommandRetry.js';
import{RollbackMatch,type RollbackAnchor}from'@smash/engine/rollback';
import type {Socket}from'socket.io-client';
import{encode,decode}from'@msgpack/msgpack';
import{CanonicalInputClock,decodeCheckpointGraph,checkpointFingerprint,parseTickCommand,type InputEpochOffer}from'@smash/engine';
import{GameEngine}from'@smash/engine/simulation';
import type{InputEvent,StateSnapshot}from'@smash/shared';
import {INPUT_BITS} from '@smash/shared';
import type {RenderState} from './InterpolationBuffer.js';
import {PairedPoseTimeline} from './PairedPoseTimeline.js';
import {ConfirmedEventLedger} from './ConfirmedEventLedger.js';
import{CanonicalProbeTracker}from'./CanonicalProbeTracker.js';

const CLIENT_REPLAY_TICKS=60;
const LIVE_CONTACT_LOOKBACK_TICKS=32;

/** Opt-in client adapter with full-match replay and predicted rendering; production defaults remain off. */
export class CanonicalClientPilot{
  mode:'legacy'|'negotiating'|'canonical'|'suspended'='legacy';
  private readonly transitReserve=new InputTransitReserve();
  private currentInputLead=6;
  private readonly attackFreeze=new AttackFreezePresentation();
  private readonly requestedContacts=new Map<string,{tick:number;payload:string}>();
  private pendingPrediction:ReturnType<CanonicalInputClock['next']>|undefined;
  private readonly commandRetry=new CanonicalCommandRetry((bytes,ack)=>{
    if(!ack){this.socket.emit('canonical:input',bytes);return;}
    this.socket.timeout(500).emit('canonical:input',bytes,(error:Error|null,result:unknown)=>ack(error?undefined:result));
  });
  private model:RollbackMatch|undefined;
  private committed:StateSnapshot|undefined;
  private frozen:RenderState|null=null;
  private ledger:ConfirmedEventLedger|undefined;
  private impacts:PredictedImpacts|undefined;
  private impactCues:ImpactCue[]=[];
  private readonly remotePresentation=new RemotePresentation();
  private readonly remoteRecovery=new RemoteRecovery();
  private readonly guardPlayback=new GuardPlayback();
  private remoteTick=0;
  presentationFraction(id:string){return this.guardPlayback.tickFor(id)!==undefined?0:this.remoteRecovery.fractionFor(id);}
  presentationTick(id:string){return id===this.hooks.playerId()?this.model?.tick:this.guardPlayback.tickFor(id)??this.remoteTick;}
  presentationPositionTick(id:string){return this.guardPlayback.tickFor(id)!==undefined?this.model?.tick:this.presentationTick(id);}
  impactState():ImpactCue[]{return this.impactCues;}
  private clearPresentation():void{this.attackFreeze.clear();this.requestedContacts.clear();this.pendingPrediction=undefined;this.transitReserve.reset();this.currentInputLead=6;this.impacts=undefined;this.impactCues=[];this.remotePresentation.clear();this.remoteRecovery.clear();this.guardPlayback.clear();this.model?.requestPresentationHistory(undefined);this.hooks.clearImpacts?.();}
  private poses:PairedPoseTimeline|undefined;
  /** One simulation timeline for every fighter. Irreversible results remain settled. */
  renderState():RenderState|null{
    if(!this.model||!this.committed)return this.frozen;
    const pending=this.model.reconcileInputs();
    this.metrics.inputReplays+=pending.replayedTicks;
    if(pending.status==='resync-required')this.resync('command replay budget');
    const snapshot=this.model.snapshot();
    const samples=new Map<number,Record<string,import('@smash/shared').PlayerState>|undefined>();
    const sample=(tick:number)=>{if(!samples.has(tick))samples.set(tick,this.model!.checkpointPlayersAt(tick)??this.model!.presentationPlayersAt(tick));return samples.get(tick);};
    const priorAborts=this.remoteRecovery.metrics.aborts;
    this.remoteTick=this.remoteRecovery.project(snapshot,this.hooks.playerId(),sample,t=>this.model!.eventsAt(t));
    this.guardPlayback.project(snapshot,this.hooks.playerId(),sample,t=>this.model!.eventsAt(t),this.remoteTick);
    const historyTicks=[this.remoteRecovery.tick,this.guardPlayback.oldestTick].filter((t):t is number=>t!==undefined);
    this.model.requestPresentationHistory(historyTicks.length?Math.min(...historyTicks):undefined);
    if(this.remoteRecovery.metrics.aborts>priorAborts)this.remotePresentation.clear();
    const historical=this.remoteTick===snapshot.tick?undefined:sample(this.remoteTick);
    const remoteSnapshot=historical?{...snapshot,tick:this.remoteTick,players:historical}:snapshot;
    const remoteFields=historical?this.poses?.project(remoteSnapshot,this.committed.tick,t=>this.model!.eventsAt(t),sample):undefined;
    if(historical)for(const [id,player]of Object.entries(historical))if(id!==this.hooks.playerId())snapshot.players[id]=structuredClone(player);
    const poseFields=this.poses?.project(snapshot,this.committed.tick,tick=>this.model!.eventsAt(tick),tick=>this.model!.checkpointPlayersAt(tick));
    for(const [id,player]of Object.entries(snapshot.players)){
      Object.assign(player,id===this.hooks.playerId()||!historical?poseFields?.get(id):remoteFields?.get(id));
      const authority=this.committed.players[id];
      if(authority)player.stocks=authority.stocks;
    }
    const local=this.hooks.playerId();
    const allowLocalCue=(h:import('@smash/shared').HitEventData,tick:number,ordinal:number)=>!this.expiredLocalContact(tick,ordinal,h)||this.impacts?.handled(tick,ordinal,h)===true;
    this.impactCues=[...(this.impacts?.project(snapshot.tick,this.committed.tick,t=>this.model!.eventsAt(t),(h,tick,ordinal)=>(!historical||h.attackerId===local||h.defenderId===local)&&allowLocalCue(h,tick,ordinal))??[]),...(historical?this.impacts?.project(this.remoteTick,this.committed.tick,t=>this.model!.eventsAt(t),h=>h.attackerId!==local&&h.defenderId!==local)??[]:[])];
    this.remotePresentation.project(snapshot.players,this.remoteTick,this.hooks.playerId(),sample,performance.now(),this.guardPlayback.ids());
    this.remoteRecovery.blend(snapshot.players,this.hooks.playerId(),sample);
    this.guardPlayback.apply(snapshot.players);
    this.attackFreeze.project(snapshot.players,snapshot.tick,t=>this.model!.eventsAt(t),id=>this.presentationTick(id)??snapshot.tick);
    return {players:new Map(Object.entries(snapshot.players)),effectPlayers:new Map(Object.entries(structuredClone(this.committed.players))),matchPhase:this.committed.matchPhase,winnerId:this.committed.winnerId};
  }
  private expiredLocalContact(tick:number,ordinal:number,hit:import('@smash/shared').HitEventData):boolean{
    const local=this.hooks.playerId(),index=hit.attackerId===local?0:hit.defenderId===local?1:-1;
    if(index===-1||!this.model)return false;
    const initial=this.model.contactHitlagAt(tick,ordinal,hit)?.[index];
    return initial!==undefined&&initial>0&&this.model.tick-tick>=initial;
  }
  drainHits(){return (this.ledger?.drain(this.model?.tick,true)??[]).map(hit=>{const p=hit.presentation;if(!p)return hit;const {ordinal,...presentation}=p;return {...hit,presentation:{...presentation,contactVisuals:p.contactVisuals&&!this.expiredLocalContact(p.tick,ordinal??0,hit)&&!this.impacts?.handled(p.tick,ordinal??0,hit)}};});}
  private effects(data:unknown):void{
    if(!this.model||!this.ledger)return;
    try{const bytes=data instanceof Uint8Array?data:data instanceof ArrayBuffer?new Uint8Array(data):undefined;
      if(bytes&&bytes.byteLength<=64*1024){const packet=decode(bytes) as {tick:number;hits:import('@smash/shared').HitEventData[]};
        if(this.ledger.accept(packet)){this.impacts?.confirm(packet.tick,packet.hits);this.poses?.confirm(packet.tick,packet.hits,tick=>this.model!.checkpointPlayersAt(tick));}
      }
    }catch{/* Malformed effects cannot mutate simulation or play effects. */}
  }
  private lastProbeAt=-Infinity;
  private initialLimit=0;
  private resyncPending=false;
  private lastResyncReason:string|undefined;
  private mismatchDetails:unknown[]=[];
  private readonly metrics={startupReceiptSamples:0,receiptClockSamples:0,commands:0,inputReplays:0,authorities:0,authorityReuses:0,predictedMatches:0,predictedMismatches:0,anchorBytes:0,resyncs:0,hardRecoveries:0,deferredPredictions:0,predictionWaits:0,authorityBudgetWaits:0,staleClockWaits:0,pacingWaits:0,unissuedSlots:0};
  shadowStatus(){const players=this.model?.checkpoint().simulation.data.state.players;return {...this.metrics,remoteRecovery:{...this.remoteRecovery.metrics,guards:this.guardPlayback.metrics.guards,guardHistoryMisses:this.guardPlayback.metrics.guardHistoryMisses,guardSafetySkips:this.guardPlayback.metrics.guardSafetySkips,tick:this.remoteTick},defensivePlayback:this.guardPlayback.status(),presentationHistory:this.model?.presentationHistoryStatus(),inputTransit:{...this.transitReserve.status(),activeLead:this.currentInputLead,adaptive:this.hooks.adaptiveLead!==false},checkpointDiagnostics:this.hooks.diagnostics===true,commandRetry:{...this.commandRetry.metrics,pending:this.commandRetry.size},mismatches:this.mismatchDetails,tick:this.model?.tick,needsResync:this.model?.needsResync,percents:players?Object.fromEntries(Object.entries(players).map(([id,p])=>[id,p.percent])):undefined,positions:players?Object.fromEntries(Object.entries(players).map(([id,p])=>[id,{x:p.x,y:p.y}])):undefined};}
  private clock:CanonicalInputClock|undefined;
  private offer:InputEpochOffer|undefined;
  private probes:CanonicalProbeTracker|undefined;
  private revision=0;
  private paused=false;
  constructor(private readonly socket:Socket,private readonly hooks:{
    activated?:()=>void;requestPresentation?:(immediate?:boolean)=>void;receiptClock?:boolean;adaptiveLead?:boolean;predictedImpacts?:boolean;clearImpacts?:()=>void;diagnostics?:boolean;profileAuthority?:(phases:Record<string,number>)=>void;
    negotiating?:()=>void;playerId:()=>string|null;nextSeq:()=>number;setSeq:(seq:number)=>void;
    adopt:(snapshot:StateSnapshot)=>void;settled?:(snapshot:StateSnapshot)=>void;clearSettled?:(preserveResult?:boolean)=>void;reset:(preserveResult?:boolean)=>void;
  }){
    socket.on('canonical:events',data=>this.effects(data));
    socket.on('canonical:command',data=>this.command(data));
    socket.on('canonical:authority',data=>this.authority(data));
    socket.on('canonical:checkpoint',data=>void this.adopt(data));
    socket.on('canonical:epoch',()=>this.suspend());
    socket.on('game:paused',()=>{this.paused=true;this.suspend();});
    socket.on('game:resumed',()=>{this.paused=false;if(this.mode==='canonical')this.probe();});
    socket.on('disconnect',()=>this.suspend());
    socket.on('canonical:fallback',data=>{const preserve=data?.reason==='closed';this.reset(preserve);this.hooks.reset(preserve);});
  }
  reset(preserveResult=false):void{this.clearPresentation();this.hooks.clearSettled?.(preserveResult);this.commandRetry.clear();this.lastProbeAt=-Infinity;this.frozen=null;this.committed=undefined;this.ledger=undefined;this.poses=undefined;this.model=undefined;this.resyncPending=false;this.revision++;this.probes?.clear();this.probes=undefined;this.clock=undefined;this.offer=undefined;this.mode='legacy';}
  private suspend():void{this.commandRetry.clear();this.frozen=this.renderState();this.clearPresentation();this.ledger=undefined;this.poses=undefined;this.model=undefined;this.resyncPending=false;this.revision++;this.probes?.clear();this.clock?.suspend();if(this.mode!=='legacy')this.mode='suspended';}
  private request(event:string,data:unknown):Promise<any>{return new Promise((resolve,reject)=>this.socket.timeout(2000).emit(event,data,(error:Error|null,response:unknown)=>error?reject(error):resolve(response)));}
  private async adopt(data:unknown):Promise<void>{
    const id=this.hooks.playerId();if(!id)return;
    this.clearPresentation();this.hooks.clearSettled?.();this.commandRetry.clear();const revision=++this.revision;this.mode='negotiating';this.hooks.negotiating?.();
    try{
      const wire=(data as {checkpoint?:unknown})?.checkpoint;if(typeof wire!=='string'||wire.length>16*1024*1024)throw Error('Invalid checkpoint');
      // Decode only to learn constructor configuration; restore validates the complete schema.
      const {decodeCheckpoint}=await import('@smash/engine');
      const config=decodeCheckpoint(wire)as ReturnType<GameEngine['createCheckpoint']>;
      const engine=new GameEngine({playerIds:Object.keys(config.data.state.players),stageId:config.config.stageId,practice:config.config.practice});
      engine.restoreEncodedCheckpoint(wire);if(!engine.createCheckpoint().data.state.players[id])throw Error('Missing local fighter');
      if(revision!==this.revision)return;
      this.hooks.adopt(engine.getSnapshot(performance.now(),{}));
      const reply=await this.request('canonical:hello',{version:2,nextSeq:this.hooks.nextSeq()});
      if(revision!==this.revision)return;if(!reply?.ok)throw Error('Handshake rejected');
      const offer=reply.offer as InputEpochOffer;
      if(offer.playerId!==id||offer.startTick!==config.data.tick+1)throw Error('Checkpoint/offer mismatch');
      this.clock??=new CanonicalInputClock(id);this.clock.begin(offer);this.offer=offer;this.initialLimit=offer.startTick+8;this.lastProbeAt=-Infinity;this.committed={...engine.getSnapshot(0,{}),hitEvents:[]};this.frozen=null;this.impacts=this.hooks.predictedImpacts?new PredictedImpacts(offer.epoch):undefined;this.poses=new PairedPoseTimeline(offer.epoch);this.ledger=new ConfirmedEventLedger(offer.epoch,Object.keys(config.data.state.players),config.data.tick);this.model=new RollbackMatch(config,offer.epoch,120,CLIENT_REPLAY_TICKS,6,true,true,true);
      // Four neutral startup frames give local browsers time to receive the resume event.
      // This is a provisional pilot lead, not final latency tuning.
      const initial=Array.from({length:4},()=>this.clock!.next({held:0,pressed:0,released:0}));
      for(const command of initial){this.model.submit(id,command);this.model.advance();}
      this.hooks.setSeq(initial.at(-1)!.seq+1);
      const ready=await this.request('canonical:ready',{epoch:offer.epoch,generation:offer.generation,initialCommands:encode(initial,{ignoreUndefined:true})});
      if(revision!==this.revision)return;if(!ready?.ok)throw Error('Readiness rejected');
      // A ready acknowledgement can precede the other peers. Do not expose live input
      // against the fixed checkpoint clock: a successful probe also proves the
      // room-wide readiness barrier has opened. Keep issued neutral frames intact.
      const tracker=new CanonicalProbeTracker(this.clock,offer.epoch,offer.generation);this.probes=tracker;
      const deadline=performance.now()+2000;
      while(revision===this.revision){
        const probe=tracker.request(performance.now()),reply=await this.request('canonical:probe',probe);
        if(revision!==this.revision)return;
        if(tracker.receive(reply,performance.now()))break;
        tracker.clear();
        if(performance.now()>=deadline)throw Error('Startup clock unavailable');
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      if(revision!==this.revision)return;
      if(this.hooks.receiptClock!==false){
        // Probe and input traffic can have different queue delays. Calibrate the
        // actual input path before exposing live controls, using the exact last
        // neutral command already registered by readiness. Allocate no new slot.
        const sent=performance.now(),receipt=await this.request('canonical:input',encode(initial.at(-1)!,{ignoreUndefined:true}));
        if(revision!==this.revision)return;
        const received=performance.now();
        if(!observeReceiptClock(this.clock,offer,sent,received,receipt,true))throw Error('Startup input receipt unavailable');
        if(this.hooks.adaptiveLead!==false)this.transitReserve.prime(received-sent);
        this.metrics.startupReceiptSamples++;
      }
      this.lastProbeAt=performance.now();this.mode='canonical';this.hooks.settled?.(this.committed!);this.hooks.activated?.();
    }catch{if(revision===this.revision){this.mode='suspended';this.probes?.clear();}}
  }
  private command(data:unknown):void{
    if(!this.model||!this.offer)return;
    try{const bytes=data instanceof Uint8Array?data:data instanceof ArrayBuffer?new Uint8Array(data):undefined;if(!bytes||bytes.byteLength>4096)return;
      const command=parseTickCommand(decode(bytes));if(!command||command.epoch!==this.offer.epoch)return;
      if(this.model.submit(command.playerId,command)==='accepted'){this.metrics.commands++;if(command.input.pressed&INPUT_BITS.SHIELD){this.guardPlayback.noteGuard(command.playerId,command.tick);if(command.playerId!==this.hooks.playerId()&&command.tick<=this.model.tick&&command.tick>=this.model.tick-24)this.model.requestPresentationHistory(Math.max(0,this.model.tick-24,Math.min(command.tick,this.model.presentationHistoryStatus().requestedFrom??command.tick)));}}
    }catch(error){this.resync(String(error));}
  }
  private authority(data:unknown):void{
    if(!this.model||!this.offer)return;
    try{const bytes=data instanceof Uint8Array?data:data instanceof ArrayBuffer?new Uint8Array(data):undefined;if(!bytes||bytes.byteLength>512*1024)return;
      const profile=this.hooks.profileAuthority,phases:Record<string,number>={bytes:bytes.byteLength};let phaseStart=profile?performance.now():0;
      const phase=(name:string)=>{if(profile){const now=performance.now();phases[name]=now-phaseStart;phaseStart=now;}};
      const packet=decode(bytes)as {version:number;epoch:string;revision:number;outputPolicy:string;graph:unknown};
      if(packet.version!==2||packet.epoch!==this.offer.epoch||packet.outputPolicy!=='per-tick')return;
      phase('wireDecodeMs');
      const anchor=decodeCheckpointGraph(packet.graph)as RollbackAnchor;phase('graphDecodeMs');
      // Diagnostic comparison is separate from mandatory core validation.
      const previous=this.hooks.diagnostics?this.model.checkpointAt(anchor.simulation.data.tick):undefined;phase('diagnosticCaptureMs');
      let result=this.model.reconcileAuthoritative(anchor,packet.revision);
      if(result.status==='resync-required'){
        // Revalidate through the core before discarding visible prediction. Retain command
        // history; replay it later at a bounded head. Never publish replay effects.
        result=this.model.reconcileAuthoritative(anchor,packet.revision,true);
        if(result.status==='replayed')this.metrics.hardRecoveries++;
      }
      phase('reconcileMs');
      if(result.status==='replayed'){if(result.reused)this.metrics.authorityReuses++;this.committed={...this.committed!,stageId:anchor.simulation.config.stageId,ledges:structuredClone(anchor.simulation.data.state.ledges),hitEvents:[],tick:anchor.simulation.data.tick,timestamp:performance.now(),lastConfirmedSeq:Object.fromEntries([...anchor.held].map(([id,last])=>[id,last.input.seq])),players:structuredClone(anchor.simulation.data.state.players),matchPhase:anchor.simulation.data.state.matchPhase,winnerId:anchor.simulation.data.state.winnerId};this.metrics.authorities++;this.metrics.anchorBytes+=bytes.byteLength;this.resyncPending=false;this.hooks.settled?.(this.committed);phase('committedCloneMs');this.requestContactPresentation(true);
        if(previous){if(checkpointFingerprint(previous)===checkpointFingerprint(anchor))this.metrics.predictedMatches++;else{this.metrics.predictedMismatches++;if(this.mismatchDetails.length<4)this.mismatchDetails.push({tick:anchor.simulation.data.tick,differences:shadowDifferences(previous,anchor)});}}
        phase('diagnosticCompareMs');
      }else if(result.status==='resync-required')this.resync('authority replay budget');
      if(profile){try{profile({...phases,replayedTicks:result.replayedTicks,reused:result.reused?1:0});}catch{/* Observational hooks cannot invalidate accepted authority. */}}
    }catch{this.resync();}
  }
  private resync(reason='local replay budget'):void{this.lastResyncReason=reason;if(this.resyncPending||!this.offer)return;this.resyncPending=true;this.metrics.resyncs++;void this.request('canonical:resync',{epoch:this.offer.epoch,generation:this.offer.generation}).catch(()=>{this.resyncPending=false;});}
  private probe():void{
    this.lastProbeAt=performance.now();
    if(!this.probes||!this.offer)return;const tracker=this.probes;
    let request:ReturnType<CanonicalProbeTracker['request']>;
    try{request=tracker.request(performance.now());}catch{return;} // Bounded probe backpressure must not stop rAF.
    void this.request('canonical:probe',request).then(reply=>{if(this.probes===tracker)tracker.receive(reply,performance.now());}).catch(()=>{});
  }
  /** Called before polling InputManager so a pacing wait cannot consume input edges. */
  canSample(now=performance.now(),pendingIntent=false):boolean{
    if(this.mode==='legacy')return true;
    if(this.mode!=='canonical'||!this.clock||!this.model||!this.committed)return false;

    if(now-this.lastProbeAt>=250)this.probe();
    if(this.pendingPrediction){this.metrics.predictionWaits++;return false;}
    // A long browser stall can outlive the clock's extrapolation horizon.
    // Keep unissued intent queued until correlated evidence refreshes it.
    if(!this.clock.isFresh(now)){this.metrics.staleClockWaits++;this.metrics.pacingWaits++;return false;}
    const estimate=this.clock.serverTarget(now);
    // Accepted authority is a historical lower bound, never projected at 60 Hz.
    const server=estimate===undefined?undefined:Math.max(estimate,this.committed.tick),lead=6;
    const adaptive=this.hooks.adaptiveLead!==false,reserve=adaptive?this.transitReserve.target(lead):lead;
    // Quiet polling leaves a future slot available for a fresh edge. Use only
    // the existing six-to-eight tick envelope; fixed-lead experiments stay fixed.
    const quietTarget=adaptive?Math.max(lead,reserve-1):reserve;
    const target=adaptive&&pendingIntent?Math.max(lead+1,reserve):quietTarget;
    this.currentInputLead=target;
    // A clock estimate cannot authorize prediction beyond the recoverable base.
    // Wait before rebasing unissued counters; already-issued identities stay intact.
    const ceiling=this.committed.tick+CLIENT_REPLAY_TICKS;
    if(this.clock.nextTick>ceiling||(server!==undefined&&server+Math.max(reserve,target)>ceiling)){
      this.metrics.authorityBudgetWaits++;this.metrics.pacingWaits++;return false;
    }
    // Retain a bounded arrival-informed reserve (six through eight ticks), rather than
    // letting it decay to zero before correcting a behind-clock sample.
    // Rebase only unissued slots; never re-date commands already sent.
    // Retained intent may use its next unissued slot while it still has the
    // current quiet-polling arrival floor. An eight-tick reserve must not
    // reuse a slot that has decayed below its seven-tick quiet floor. Do not discard it just
    // because a timer woke late; idle traffic still catches up normally.
    const retain= pendingIntent&&server!==undefined&&this.clock.nextTick>this.model.tick&&this.clock.nextTick>=server+quietTarget&&this.clock.nextTick<=server+target;
    if(retain)this.currentInputLead=this.clock.nextTick-server!;
    if(!retain&&server!==undefined&&this.clock.nextTick<server+target){
      const next=server+target;this.metrics.unissuedSlots+=next-this.clock.nextTick;
      this.clock.advanceTo(next);
    }
    const allowed=!this.model.needsResync&&this.clock.nextTick<=(server===undefined?this.initialLimit:server+target);
    if(!allowed)this.metrics.pacingWaits++;
    return allowed;
  }
  /** Quiet frozen frames still need timely polling; this never assigns a command. */
  hasFrozenLocalInput():boolean{
    const id=this.hooks.playerId();
    return this.mode==='canonical'&&!!id&&!!this.model&&
      (this.model.checkpointPlayersAt(this.model.tick)?.[id]?.hitlagFramesRemaining??0)>0;
  }
  /** Scheduling hint only: the wake must still pass canSample and its barriers. */
  nextSampleDelay(now=performance.now()):number|undefined{
    if(this.pendingPrediction||this.mode!=='canonical'||!this.clock?.isFresh(now)||!this.model||!this.committed||this.model.needsResync)return;
    const server=Math.max(this.clock.serverTarget(now)!,this.committed.tick),ceiling=this.committed.tick+CLIENT_REPLAY_TICKS;
    if(this.clock.nextTick>ceiling||server+this.currentInputLead>ceiling)return;
    if(this.clock.nextTick<=server+this.currentInputLead)return 0;
    return this.clock.millisecondsUntilServerTick(this.clock.nextTick-this.currentInputLead,now);
  }

  abortBufferedInput():void{this.suspend();this.resync('negotiation input overflow');}
  prepare(sample:InputEvent,dispatch?:(input:InputEvent)=>void,prepared?:(input:InputEvent)=>void):InputEvent|undefined{
    if(this.mode==='legacy')return sample;if(this.mode!=='canonical'||!this.clock||this.pendingPrediction)return;
    const {tick:_tick,seq:_seq,playerId:_id,attackAim:_aim,...input}=sample;
    const command=this.clock.next(input);this.hooks.setSeq(command.seq+1);
    const model=this.model,offer=this.offer;
    const work=model?model.pendingReplayTicks+Math.abs(command.tick-model.tick)+(command.tick<=model.tick?1:0):0;
    const deferred=!!dispatch&&work>1;
    const valid=()=>this.mode==='canonical'&&this.model===model&&this.offer===offer;
    const predict=()=>{try{
      if(!valid())return;
      if(model&&!model.needsResync){model.submit(command.playerId,command,command.tick);const result=model.reconcileInputs();this.metrics.inputReplays+=result.replayedTicks;if(result.status==='resync-required')this.resync();else{let steps=0;while(model.tick<command.tick&&steps++<60)if(!model.advance())break;}}
      if(valid()){this.requestContactPresentation();prepared?.(command.input);}
    }finally{if(this.pendingPrediction===command)this.pendingPrediction=undefined;}};
    if(deferred){this.pendingPrediction=command;this.metrics.deferredPredictions++;}
    // Engine.IO binary headers drain on a microtask. Yield before multi-tick
    // prediction so their attachment reaches the wire before expensive work.
    dispatch?.(command.input);
    if(deferred)queueMicrotask(predict);else predict();
    return command.input;
  }
  /** Wake the existing bounded draw scheduler for contact discovered between rAFs.
   * Never restore a historical reaction or extend simulation hitlag. */
  private requestContactPresentation(immediate=false):void{
    if(this.mode!=='canonical'||!this.hooks.requestPresentation||!this.model||this.model.needsResync)return;
    const head=this.model.tick;
    for(const [key,contact]of this.requestedContacts)if(contact.tick<head-64)this.requestedContacts.delete(key);
    let fresh=false;
    for(let tick=Math.max(0,head-LIVE_CONTACT_LOOKBACK_TICKS);tick<=head;tick++)for(const [ordinal,hit]of(this.model.eventsAt(tick)?.hits??[]).entries()){
      const key=JSON.stringify([tick,ordinal,hit.attackerId,hit.defenderId,hit.moveId]),payload=JSON.stringify([hit.damage,hit.knockbackMagnitude]);
      if(this.requestedContacts.get(key)?.payload===payload)continue;
      const initial=this.model.contactHitlagAt(tick,ordinal,hit);
      if(!initial||!initial.some(frames=>frames>head-tick))continue;
      this.requestedContacts.set(key,{tick,payload});fresh=true;
    }
    if(fresh)this.hooks.requestPresentation(immediate);
  }
  send(input:InputEvent):boolean{
    if(this.mode==='legacy')return false;if(this.mode!=='canonical'||!this.offer)return true;
    const epoch=this.offer.epoch,generation=this.offer.generation,clock=this.clock,sentMs=performance.now(),issuedLead=this.currentInputLead;this.commandRetry.send(encode({version:2,epoch,playerId:input.playerId,tick:input.tick,seq:input.seq,input},{ignoreUndefined:true}),(reply,attempt)=>{if(attempt===1&&this.offer?.epoch===epoch&&this.offer.generation===generation){if(clock&&this.clock===clock&&this.hooks.receiptClock!==false&&observeReceiptClock(clock,{epoch,generation},sentMs,performance.now(),reply))this.metrics.receiptClockSamples++;if(this.hooks.adaptiveLead!==false)this.transitReserve.observe(issuedLead,input.tick,reply);}},(input.pressed|input.released)!==0);return true;
  }
}

function shadowDifferences(left:unknown,right:unknown):unknown[]{
  const differences:unknown[]=[];const seen=new WeakMap<object,WeakSet<object>>();
  function visit(a:unknown,b:unknown,path:string,depth=0):void{
    if(differences.length>=6||depth>64||Object.is(a,b))return;
    if(a&&b&&typeof a==='object'&&typeof b==='object'){
      const previous=seen.get(a)??new WeakSet<object>();if(previous.has(b))return;previous.add(b);seen.set(a,previous);
      if(a instanceof Map&&b instanceof Map){visit([...a],[...b],path+'.entries',depth+1);return;}
      if(a instanceof Set&&b instanceof Set){visit([...a],[...b],path+'.values',depth+1);return;}
      for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
        if(!Object.hasOwn(a,key)||!Object.hasOwn(b,key))differences.push({path:path+'.'+key,predicted:Object.hasOwn(a,key)?'present':'absent',authoritative:Object.hasOwn(b,key)?'present':'absent'});
        else visit((a as Record<string,unknown>)[key],(b as Record<string,unknown>)[key],path+'.'+key,depth+1);
      }return;
    }
    differences.push({path,predicted:typeof a==='object'?'object':String(a),authoritative:typeof b==='object'?'object':String(b)});
  }
  visit(left,right,'anchor');return differences.length?differences:[{kind:'reference-sharing-or-order'}];
}
