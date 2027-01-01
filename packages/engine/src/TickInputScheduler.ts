import type {InputEvent} from '@smash/shared';
import {TickInputHistory,type CommandResult} from './TickInputHistory.js';

/** Deterministic scheduling primitive; no wall clock, transport or live engine mutation. */
export class TickInputScheduler{
  private readonly history:TickInputHistory;
  private readonly previous=new Map<string,{tick:number;input:InputEvent}>();
  private nextTick:number;
  private correction:number|undefined;
  constructor(epoch:string,private readonly players:readonly string[],startTick=0,private readonly heldTicks=6,baselines?:Readonly<Record<string,{tick:number;seq:number}>>){
    if(!Number.isSafeInteger(startTick)||startTick<0||!Number.isSafeInteger(heldTicks)||heldTicks<0)throw Error('Invalid scheduler configuration');
    this.players=[...players];this.history=new TickInputHistory(epoch,players,256,8,baselines);this.nextTick=startTick;
  }
  receive(owner:string,packet:unknown):CommandResult{
    const result=this.history.accept(owner,packet,this.nextTick);
    if(result==='accepted'){
      // A late accepted command requests replay; it never shifts into the next free tick.
      const tick=(packet as {tick:number}).tick;
      if(tick<this.nextTick)this.correction=Math.min(this.correction??tick,tick);
    }
    return result;
  }
  consume(tick:number):Map<string,{input:InputEvent;predicted:boolean}>{
    if(tick!==this.nextTick)throw Error('Simulation ticks must be consumed consecutively');
    const frame=new Map<string,{input:InputEvent;predicted:boolean}>();
    for(const id of this.players){
      const command=this.history.get(id,tick);
      if(command){this.previous.set(id,{tick,input:command.input});frame.set(id,{input:command.input,predicted:false});continue;}
      const previous=this.previous.get(id);
      const input:InputEvent=previous&&tick-previous.tick<=this.heldTicks?
        {...previous.input,tick,seq:-1,pressed:0,released:0,faceAttackPressed:false,smashAttack:false}:
        {playerId:id,tick,seq:-1,held:0,pressed:0,released:0};
      frame.set(id,{input,predicted:true});
    }
    this.nextTick++;this.history.prune(this.nextTick);
    return frame;
  }
  heldHistory(){return structuredClone(this.previous);}
  getCommand(playerId:string,tick:number){return this.history.get(playerId,tick);}
  drainCorrectionTick():number|undefined{const tick=this.correction;this.correction=undefined;return tick;}
}
