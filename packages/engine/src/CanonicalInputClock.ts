import {parseTickCommand} from './TickCommandValidation.js';
import type {InputEvent} from '@smash/shared';
import type {TickCommand} from './TickInputHistory.js';

export interface InputEpochOffer {
  version:2;epoch:string;generation:number;playerId:string;tickRate:60;
  startTick:number;nextSeq:number;
}
export interface TickProbe {
  epoch:string;generation:number;clientSentMs:number;clientReceivedMs:number;
  serverTick:number;serverProcessingMs:number;
}
const TICK_MS=1000/60;
/** Epoch/tick clock primitive. Transport must authenticate offers and match probe IDs.
 * Only client-local elapsed times are subtracted; server wall-clock origins are unused.
 */
export class CanonicalInputClock {
  private offer:InputEpochOffer|undefined;
  private tick=0;
  private seq=0;
  private suspended=true;
  private receiptBounds:{clientMs:number;lower:number;upper:number;correctedMs:number}|undefined;
  private anchor:{clientMs:number;serverTick:number;networkRtt:number;uncertaintyMs:number}|undefined;
  constructor(private readonly playerId:string){if(!playerId)throw Error('Invalid player');}
  begin(offer:InputEpochOffer):void{
    if(offer.version!==2||offer.tickRate!==60||offer.playerId!==this.playerId||!offer.epoch||offer.epoch.length>128||
      ![offer.generation,offer.startTick,offer.nextSeq].every(n=>Number.isSafeInteger(n)&&n>=0)||
      (this.offer&&(offer.generation<=this.offer.generation||offer.epoch===this.offer.epoch||offer.nextSeq<this.seq)))throw Error('Invalid or stale input epoch');
    this.offer={...offer};this.tick=offer.startTick;this.seq=offer.nextSeq;this.anchor=undefined;this.receiptBounds=undefined;this.suspended=false;
  }
  suspend():void{this.suspended=true;this.anchor=undefined;this.receiptBounds=undefined;}
  observe(probe:TickProbe):boolean{
    if(this.suspended||!this.offer||probe.epoch!==this.offer.epoch||probe.generation!==this.offer.generation)return false;
    const elapsed=probe.clientReceivedMs-probe.clientSentMs;
    if(![probe.clientSentMs,probe.clientReceivedMs,probe.serverProcessingMs].every(Number.isFinite)||
      !Number.isSafeInteger(probe.serverTick)||probe.serverTick<0||probe.serverProcessingMs<0||
      elapsed<probe.serverProcessingMs||elapsed>2000)return false;
    const networkRtt=elapsed-probe.serverProcessingMs;
    const previous=this.anchor;
    if(previous&&probe.clientReceivedMs<previous.clientMs)return false;
    const midpoint=probe.serverTick+networkRtt/(2*TICK_MS);
    const projected=previous?previous.serverTick+(probe.clientReceivedMs-previous.clientMs)/TICK_MS:midpoint;
    // At receipt the server may be anywhere between the reported tick and
    // that tick plus the full network RTT. Half-RTT is not a fresh exact time:
    // asymmetric queues can move that midpoint backwards by many ticks.
    // Keep a consistent clock while it remains causally possible. A genuinely
    // inconsistent observation (including a server stall) still resets it.
    const upper=probe.serverTick+networkRtt/TICK_MS;
    const consistent=projected>=probe.serverTick-1&&projected<=upper+1;
    const serverTick=!previous?midpoint:consistent?projected:Math.max(probe.serverTick,Math.min(upper,projected));
    const selected=!previous||!consistent||networkRtt<previous.networkRtt||probe.clientReceivedMs-previous.clientMs>=250;
    this.anchor={clientMs:probe.clientReceivedMs,serverTick,networkRtt,
      uncertaintyMs:networkRtt/2+Math.abs(serverTick-midpoint)*TICK_MS};
    return selected;
  }


  /** Correlated receipt intervals tighten a persistently biased initial estimate.
   * Keep probe/stall validation above; refine at most one tick
   * per tick of local elapsed time, and never change issued command counters. */
  observeReceipt(probe:TickProbe,initialize=false,tooFuture=false):boolean{
    const before=this.anchor,selected=this.observe(probe);
    if(!this.anchor||this.anchor===before)return selected;
    const now=probe.clientReceivedMs,rtt=probe.clientReceivedMs-probe.clientSentMs-probe.serverProcessingMs;
    const lower=probe.serverTick-1,upper=probe.serverTick+rtt/TICK_MS+1,prior=this.receiptBounds;
    const elapsed=prior?(now-prior.clientMs)/TICK_MS:0;
    const lo=prior?Math.max(lower,prior.lower):lower;
    const hi=prior?Math.min(upper,prior.upper+elapsed):upper;
    if(lo>hi){this.receiptBounds={clientMs:now,lower,upper,correctedMs:now};return selected;}
    let correctedMs=prior?.correctedMs??now;
    // Before live activation, center the first input-path interval immediately.
    // Later receipts keep the existing bounded slew; counters are never rewritten.
    const allowance=initialize&&!prior?Infinity:prior?Math.min(1,Math.max(0,(now-correctedMs)/TICK_MS)):0;
    // A historical lower bound cannot advance with local time: the server may stall.
    // A future rejection permits bounded downward refinement toward the interval
    // center (an estimate, not an assertion of symmetric transport).
    const delta=(lo+hi)/2-this.anchor.serverTick;
    const correction=Math.max(tooFuture?-allowance:0,Math.min(allowance,delta));
    if(correction!==0){this.anchor.serverTick+=correction;correctedMs=now;
      const midpoint=probe.serverTick+rtt/(2*TICK_MS);
      this.anchor.uncertaintyMs=rtt/2+Math.abs(this.anchor.serverTick-midpoint)*TICK_MS;
    }
    this.receiptBounds={clientMs:now,lower:lo,upper:hi,correctedMs};return selected||correction!==0;
  }

  /** A capped diagnostic estimate is not authorization to issue live inputs. */
  isFresh(nowMs:number):boolean{
    return !this.suspended&&!!this.anchor&&Number.isFinite(nowMs)&&nowMs>=this.anchor.clientMs&&nowMs-this.anchor.clientMs<=500;
  }

  /** Time until a server-tick boundary, for scheduling only. Never allocates a slot. */
  millisecondsUntilServerTick(tick:number,nowMs:number):number|undefined{
    if(!this.isFresh(nowMs)||!Number.isSafeInteger(tick)||tick<0)return;
    const age=nowMs-this.anchor!.clientMs;
    const wait=Math.max(0,(tick-this.anchor!.serverTick)*TICK_MS-age);
    if(age+wait>500)return;
    return wait;
  }

  get nextTick():number{return this.tick;}
  /** Move only unissued slots; preserve the negotiated seq-minus-tick identity. */
  advanceTo(tick:number):void{
    if(this.suspended||!this.offer||!Number.isSafeInteger(tick)||tick<this.tick||!Number.isSafeInteger(this.seq+tick-this.tick))throw Error('Invalid clock advance');
    this.seq+=tick-this.tick;this.tick=tick;
  }
  /** Unclamped server estimate, unlike the legacy diagnostic target(). */
  serverTarget(nowMs:number):number|undefined{
    if(this.suspended||!this.anchor||!Number.isFinite(nowMs)||nowMs<this.anchor.clientMs)return;
    // Stop extrapolating if control probes stop arriving; never run away on stale time.
    return Math.floor(this.anchor.serverTick+Math.min(500,nowMs-this.anchor.clientMs)/TICK_MS);
  }
  target(nowMs:number):{tick:number;uncertaintyMs:number}|undefined{
    if(this.suspended||!this.anchor||!Number.isFinite(nowMs)||nowMs<this.anchor.clientMs)return;
    return {tick:Math.max(this.tick,Math.floor(this.anchor.serverTick+(nowMs-this.anchor.clientMs)/TICK_MS)),uncertaintyMs:this.anchor.uncertaintyMs+TICK_MS};
  }
  next(input:Omit<InputEvent,'tick'|'seq'|'playerId'>):TickCommand{
    if(this.suspended||!this.offer)throw Error('Input epoch is suspended');
    if(!Number.isSafeInteger(this.tick+1)||!Number.isSafeInteger(this.seq+1))throw Error('Input counter exhausted');
    const command:TickCommand={version:2,epoch:this.offer.epoch,playerId:this.playerId,tick:this.tick,seq:this.seq,
      input:{...structuredClone(input),playerId:this.playerId,tick:this.tick,seq:this.seq}};
    const validated=parseTickCommand(command);if(!validated)throw Error('Invalid sampled input');
    this.tick++;this.seq++;return validated;
  }
}
