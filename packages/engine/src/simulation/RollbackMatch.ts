import {SMASH_CHARGE_MAX_FRAMES,MoveId} from '@smash/shared';
import {checkpointFingerprint} from '../checkpointCodec.js';
import type{InputEvent,PlayerState}from'@smash/shared';
import{GameEngine}from'./GameEngine.js';
import{TickInputHistory,type CommandResult}from'../TickInputHistory.js';
import{parseTickCommand}from'../TickCommandValidation.js';

export interface RollbackAnchor{
  epoch:string;
  simulation:ReturnType<GameEngine['createCheckpoint']>;
  /** Last actual command, including its original tick, for held-input prediction. */
  held:Map<string,{tick:number;input:InputEvent}>;
}
export type ReplayResult={status:'replayed'|'resync-required'|'stale';replayedTicks:number;reused?:true};
/** Full speculative match core. No rendering/audio/socket effects; authority stays external. */
export class RollbackMatch{
  private readonly engine:GameEngine;
  private readonly history:TickInputHistory;
  private readonly checkpoints=new Map<number,RollbackAnchor>();
  private readonly outputs=new Map<number,{hits:import('@smash/shared').HitEventData[];kos:import('@smash/shared').KOEventData[];hitlag:[number,number][]}>();
  private held=new Map<string,{tick:number;input:InputEvent}>();
  private readonly players:readonly string[];
  private readonly options:ConstructorParameters<typeof GameEngine>[0];
  private presentationStart:number|undefined;
  private readonly retiredPresentation=new Map<number,Record<string,PlayerState>>();
  private readonly presentationMetrics={verifiedAnchors:0,archivedFrames:0,reads:0};
  private dirty:number|undefined;
  private confirmedTick:number;
  private authorityRevision=-1;
  private blocked=false;
  constructor(initial:ReturnType<GameEngine['createCheckpoint']>,private readonly epoch:string,
    private readonly retainedTicks=120,private readonly maxReplayTicks=60,private readonly heldTicks=6,private readonly separateOutputs=false,private readonly reuseAuthority=true,private readonly preserveChargeIntent=false){
    if(!Number.isSafeInteger(retainedTicks)||retainedTicks<2||retainedTicks>256||!Number.isSafeInteger(maxReplayTicks)||maxReplayTicks<1||maxReplayTicks>=retainedTicks||!Number.isSafeInteger(heldTicks)||heldTicks<0)throw Error('Invalid rollback budget');
    this.players=Object.keys(initial.data.state.players);
    this.options={playerIds:[...this.players],stageId:initial.config.stageId,practice:initial.config.practice};
    this.engine=new GameEngine(this.options);this.engine.restoreCheckpoint(initial);
    if(separateOutputs){this.engine.clearHitEvents();this.engine.getKOEvents();}
    this.confirmedTick=initial.data.tick;
    this.history=new TickInputHistory(epoch,this.players,retainedTicks,8);
    this.save();
  }
  get tick():number{return this.engine.getCurrentTick();}
  get needsResync():boolean{return this.blocked;}
  /** Work estimate only; reading it never reconciles or advances the model. */
  get pendingReplayTicks():number{return this.dirty===undefined?0:Math.max(0,this.tick-this.dirty+1);}
  get checkpointCount():number{return this.checkpoints.size;}
  checkpoint():RollbackAnchor{
    // GameEngine already returns a detached graph. Clone only held inputs here,
    // rather than copying the complete simulation a second time on every tick.
    return {epoch:this.epoch,simulation:this.engine.createCheckpoint(),held:structuredClone(new Map(this.players.filter(id=>this.held.has(id)).map(id=>[id,this.held.get(id)!])))};
  }
  checkpointAt(tick:number):RollbackAnchor|undefined{const value=this.checkpoints.get(tick);return value?structuredClone(value):undefined;}
  /** Detached presentation read; full rollback checkpoints and retention stay unchanged. */
  checkpointPlayersAt(tick:number):Record<string,PlayerState>|undefined{
    const value=this.checkpoints.get(tick);return value?structuredClone(value.simulation.data.state.players):undefined;
  }
  snapshot(){return structuredClone(this.engine.getSnapshot(0,{}));}
  eventsAt(tick:number){const value=this.outputs.get(tick);return value?structuredClone({hits:value.hits,kos:value.kos}):undefined;}
  /** Recorded contact timing survives retirement of rollback checkpoints. Not a new freeze. */
  contactHitlagAt(tick:number,ordinal:number,hit:import('@smash/shared').HitEventData):[number,number]|undefined{
    const value=this.outputs.get(tick),sample=value?.hits[ordinal];
    if(!sample||sample.attackerId!==hit.attackerId||sample.defenderId!==hit.defenderId||sample.moveId!==hit.moveId||sample.damage!==hit.damage||sample.knockbackMagnitude!==hit.knockbackMagnitude)return;
    const timing=value!.hitlag[ordinal];return timing?[...timing]:undefined;
  }
  /** Presentation-only retired states, never available to rollback/input replay. */
  requestPresentationHistory(fromTick:number|undefined):void{
    if(fromTick===undefined){this.presentationStart=undefined;this.retiredPresentation.clear();return;}
    if(!Number.isSafeInteger(fromTick)||fromTick<Math.max(0,this.tick-24)||fromTick>this.tick)throw Error('Invalid presentation history request');
    this.presentationStart=fromTick;this.prunePresentation(this.tick);
  }
  presentationPlayersAt(tick:number):Record<string,PlayerState>|undefined{
    if(this.presentationStart===undefined||tick<this.presentationStart||tick<this.tick-24)return;
    const players=this.retiredPresentation.get(tick);if(players){this.presentationMetrics.reads++;return structuredClone(players);}
  }
  presentationHistoryStatus(){return {...this.presentationMetrics,requestedFrom:this.presentationStart,frames:this.retiredPresentation.size};}
  private prunePresentation(head:number):void{for(const tick of this.retiredPresentation.keys())if(this.presentationStart===undefined||tick<Math.max(head-24,this.presentationStart))this.retiredPresentation.delete(tick);}
  private archivePresentation(anchorTick:number,head:number):void{
    if(this.presentationStart===undefined)return;
    this.prunePresentation(head);let added=0;
    for(const [tick,checkpoint]of this.checkpoints)if(tick>=Math.max(head-24,this.presentationStart)&&tick<anchorTick){
      // Stored checkpoints are detached and never exposed directly. Retain only
      // their player graph, not a second rollback checkpoint or new simulation.
      this.retiredPresentation.set(tick,checkpoint.simulation.data.state.players);added++;
    }
    if(added){this.presentationMetrics.verifiedAnchors++;this.presentationMetrics.archivedFrames+=added;}
  }
  inputAt(playerId:string,tick:number){return this.history.get(playerId,tick);}
  submit(owner:string,packet:unknown,validationTick=this.tick+1):CommandResult{
    const result=this.history.accept(owner,packet,validationTick);
    if(result==='accepted'){
      const command=parseTickCommand(packet)!;
      if(command.tick<=this.tick&&command.tick>this.confirmedTick)this.dirty=Math.min(this.dirty??command.tick,command.tick);
    }
    return result;
  }
  advance():boolean{
    if(this.blocked)throw Error('Authoritative resync required');
    if(this.dirty!==undefined)throw Error('Reconcile pending inputs before advancing');
    return this.step();
  }
  private step():boolean{
    if(this.engine.isMatchOver())return false;
    const tick=this.tick+1,inputs=new Map<string,InputEvent>();
    for(const id of this.players){
      const command=this.history.get(id,tick);
      if(command){this.held.set(id,{tick,input:command.input});inputs.set(id,command.input);continue;}
      const last=this.held.get(id);
      const inferred:InputEvent=last&&tick-last.tick<=this.heldTicks?
        {...last.input,tick,seq:-1,pressed:0,released:0,faceAttackPressed:false,smashAttack:false}:
        {playerId:id,tick,seq:-1,held:0,pressed:0,released:0};
      // Silence is not an explicit release of a self-capped charge. Keep only
      // the authenticated owner's source flag, never movement/buttons/edges.
      // Defaults remain unchanged; canonical peers enable this same bounded policy.
      if(this.preserveChargeIntent&&last&&tick-last.tick>this.heldTicks&&tick-last.tick<=SMASH_CHARGE_MAX_FRAMES){
        const player=this.checkpoints.get(this.tick)?.simulation.data.state.players[id],owner=player?.smashChargeSource;
        if(player?.state==='ATTACK'&&player.currentMoveId&&[MoveId.FORWARD_SMASH,MoveId.UP_SMASH,MoveId.DOWN_SMASH].includes(player.currentMoveId)&&
          (owner==='face'&&last.input.faceAttackHeld===true||owner==='stick'&&last.input.rightStickHeld===true)){
          inferred.faceAttackHeld=owner==='face';inferred.rightStickHeld=owner==='stick';inferred.faceAttackPressed=false;
        }
      }
      inputs.set(id,inferred);
    }
    this.engine.tickGame(inputs);
    if(this.separateOutputs){const snapshot=this.engine.getSnapshot(0,{}),hits=snapshot.hitEvents??[];
      this.outputs.set(this.tick,structuredClone({hits,kos:this.engine.getKOEvents(),hitlag:hits.map(h=>[snapshot.players[h.attackerId]!.hitlagFramesRemaining,snapshot.players[h.defenderId]!.hitlagFramesRemaining] as [number,number])}));this.engine.clearHitEvents();}
    this.save();return true;
  }
  private save():void{
    this.checkpoints.set(this.tick,this.checkpoint());
    for(const tick of this.checkpoints.keys())if(tick<this.tick-this.retainedTicks+1)this.checkpoints.delete(tick);
    for(const tick of this.outputs.keys())if(tick<this.tick-this.retainedTicks+1)this.outputs.delete(tick);
    this.history?.prune(this.tick+1);
    this.prunePresentation(this.tick);
  }
  reconcileInputs():ReplayResult{
    if(this.blocked)return {status:'resync-required',replayedTicks:0};
    if(this.dirty===undefined)return {status:'replayed',replayedTicks:0};
    const head=this.tick,base=this.checkpoints.get(this.dirty-1);
    if(!base||head-base.simulation.data.tick>this.maxReplayTicks){this.blocked=true;return {status:'resync-required',replayedTicks:0};}
    return this.restoreAndReplay(base,head,false);
  }
  /** Authenticated server anchors only. The checkpoint alone lacks held-input ages. */
  reconcileAuthoritative(anchor:RollbackAnchor,revision:number,discardPrediction=false):ReplayResult{
    if(anchor.epoch!==this.epoch||!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid authoritative epoch/revision');
    if(this.separateOutputs&&(anchor.simulation.data.hitEvents.length||anchor.simulation.data.koEvents.length))throw Error('Expected per-tick output policy');
    const candidate=new GameEngine(this.options);candidate.restoreCheckpoint(anchor.simulation);
    const tick=candidate.getCurrentTick();
    if(tick<this.confirmedTick||revision<=this.authorityRevision)return {status:'stale',replayedTicks:0};
    if(Object.keys(candidate.createCheckpoint().data.state.players).join('\0')!==this.players.join('\0'))throw Error('Incompatible checkpoint roster');
    if(!(anchor.held instanceof Map)||anchor.held.size>this.players.length)throw Error('Invalid held-input anchor');
    for(const [id,last]of anchor.held){
      if(!this.players.includes(id)||!last||last.tick>tick||last.tick!==last.input?.tick||
        !parseTickCommand({version:2,epoch:this.epoch,playerId:id,tick:last.tick,seq:last.input.seq,input:last.input}))throw Error('Invalid held-input anchor');
    }
    const head=discardPrediction?tick:Math.max(this.tick,tick);
    if(head-tick>this.maxReplayTicks){this.blocked=true;return {status:'resync-required',replayedTicks:0};}
    // A same-turn command/anchor batch must observe pending contacts before its
    // pre-anchor history is retired. Stop the observation pass at the incoming
    // base; future ticks run only once. Bound both passes by one existing budget.
    const enteredDirty=this.dirty!==undefined;
    let observedTicks=0;
    if(!discardPrediction&&!this.blocked&&this.dirty!==undefined&&this.dirty<=tick&&tick<=this.tick){
      const base=this.checkpoints.get(this.dirty-1);
      if(base&&head-base.simulation.data.tick<=this.maxReplayTicks){
        observedTicks=this.restoreAndReplay(base,tick,false).replayedTicks;
      }
    }
    // Validation and budget guards above are mandatory even for exact matches.
    // Pending inputs can make a cached checkpoint stale; blocked/discard recovery
    // must restore authority explicitly rather than trusting the speculative head.
    const canReuse=this.reuseAuthority&&!enteredDirty&&!discardPrediction&&!this.blocked&&this.dirty===undefined&&tick<this.tick;
    const canArchive=this.presentationStart!==undefined&&!discardPrediction&&!this.blocked;
    const retained=canReuse||canArchive?this.checkpoints.get(tick):undefined;
    const matches=retained!==undefined&&checkpointFingerprint(retained)===checkpointFingerprint(anchor);
    if(canArchive&&matches)this.archivePresentation(tick,head);
    if(discardPrediction)this.requestPresentationHistory(undefined);
    if(canReuse&&matches){
      this.authorityRevision=revision;this.confirmedTick=tick;
      // Future checkpoints, outputs and current held-input ages are already the
      // deterministic continuation of this exact anchor. Do not replay effects.
      for(const old of this.checkpoints.keys())if(old<tick)this.checkpoints.delete(old);
      return {status:'replayed',replayedTicks:0,reused:true};
    }
    this.authorityRevision=revision;this.confirmedTick=tick;this.blocked=false;
    const result=this.restoreAndReplay(structuredClone(anchor),head,true);return {...result,replayedTicks:observedTicks+result.replayedTicks};
  }
  private restoreAndReplay(anchor:RollbackAnchor,head:number,authoritative:boolean):ReplayResult{
    for(const tick of this.outputs.keys())if(tick>anchor.simulation.data.tick)this.outputs.delete(tick);
    this.engine.restoreCheckpoint(anchor.simulation);this.held=structuredClone(anchor.held);this.dirty=undefined;
    if(authoritative)this.checkpoints.clear();else for(const tick of this.checkpoints.keys())if(tick>this.tick)this.checkpoints.delete(tick);
    this.save();let replayedTicks=0;
    while(this.tick<head&&this.step())replayedTicks++;
    return {status:'replayed',replayedTicks};
  }
}
