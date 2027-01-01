import {parseTickCommand} from './TickCommandValidation.js';
import type { InputEvent } from '@smash/shared';
import { checkpointFingerprint } from './checkpointCodec.js';

export interface TickCommand {
  version: 2;
  epoch: string;
  playerId: string;
  tick: number;
  seq: number;
  input: InputEvent;
}
export type CommandResult = 'accepted'|'duplicate'|'conflict'|'too-old'|'too-future'|'invalid';
/** Pure bounded command history. Not connected to the legacy production transport. */
export class TickInputHistory {
  private readonly startTicks = new Map<string,number>();
  private readonly sequenceOffsets = new Map<string,number>();
  private readonly commands = new Map<string,Map<number,TickCommand>>();
  constructor(private readonly epoch:string, players:readonly string[],private readonly retainedTicks=256,private readonly futureTicks=8, baselines?:Readonly<Record<string,{tick:number;seq:number}>>) {
    if(!epoch||new Set(players).size!==players.length||!players.length||!Number.isSafeInteger(retainedTicks)||retainedTicks<1||!Number.isSafeInteger(futureTicks)||futureTicks<0)throw Error('Invalid input history configuration');
    for(const id of players){
      this.commands.set(id,new Map());
      const baseline=baselines?.[id];
      if(baselines&&(!baseline||![baseline.tick,baseline.seq].every(n=>Number.isSafeInteger(n)&&n>=0)))throw Error('Invalid input sequence baseline');
      if(baseline){this.sequenceOffsets.set(id,baseline.seq-baseline.tick);this.startTicks.set(id,baseline.tick);}
    }
  }
  /** Authenticated owner is supplied by transport, never inferred from the packet. */
  accept(owner:string,packet:unknown,currentTick:number):CommandResult {
    const command=parseTickCommand(packet);
    if(!command)return 'invalid';
    if(!Number.isSafeInteger(currentTick)||currentTick<0)return 'invalid';
    const history=this.commands.get(owner);
    if(!history||!command||command.version!==2||command.epoch!==this.epoch||command.playerId!==owner||
      !Number.isSafeInteger(command.tick)||command.tick<0||!Number.isSafeInteger(command.seq)||command.seq<0||
      command.input?.playerId!==owner||command.input.tick!==command.tick||command.input.seq!==command.seq)return 'invalid';
    if(command.tick<(this.startTicks.get(owner)??0))return 'too-old';
    if(command.tick<currentTick-this.retainedTicks+1)return 'too-old';
    if(command.tick>currentTick+this.futureTicks)return 'too-future';
    const input=command.input;
    for(const bits of [input.held,input.pressed,input.released])if(!Number.isInteger(bits)||bits<0||bits>0xfff)return 'invalid';
    for(const axis of [input.stickX,input.stickY,input.cStickX,input.cStickY])if(axis!==undefined&&(!Number.isFinite(axis)||Math.abs(axis)>1))return 'invalid';
    // Canonical logical sequence advances once per tick, including neutral commands.
    const offset=this.sequenceOffsets.get(owner);
    if(offset!==undefined&&offset!==command.seq-command.tick)return 'conflict';
    const copy=structuredClone(command);
    // Fixed key ordering prevents packet object key order from changing duplicate identity.
    const canonical=(c:TickCommand)=>checkpointFingerprint(Object.fromEntries(Object.keys(c.input).sort().map(k=>[k,c.input[k as keyof InputEvent]])));
    const previous=history.get(command.tick);
    if(previous)return canonical(previous)===canonical(copy)?'duplicate':'conflict';
    this.sequenceOffsets.set(owner,command.seq-command.tick);
    history.set(command.tick,copy);
    this.prune(currentTick);
    return 'accepted';
  }
  get(playerId:string,tick:number):TickCommand|undefined {
    const command=this.commands.get(playerId)?.get(tick);
    return command?structuredClone(command):undefined;
  }
  prune(currentTick:number):void {
    if(!Number.isSafeInteger(currentTick)||currentTick<0)throw Error('Invalid simulation tick');
    for(const history of this.commands.values())for(const tick of history.keys())if(tick<currentTick-this.retainedTicks+1)history.delete(tick);
  }
}
