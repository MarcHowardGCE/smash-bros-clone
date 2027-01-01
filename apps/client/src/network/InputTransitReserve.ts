/** Canonical-only arrival margin. Existing commands are never re-dated. */
export class InputTransitReserve {
 private floor=0;
 private base=6;
 private startupRttMs:number|undefined;
 private observations=0;
 private adjustments=0;
 target(base:number):number{this.base=base;return Math.min(8,Math.max(base,this.floor));}
 /** Seed the existing six-to-eight tick envelope before the first live edge.
  * A neutral receipt measures the input path without issuing a new command. */
 prime(roundTripMs:number):void{
  if(!Number.isFinite(roundTripMs)||roundTripMs<0||roundTripMs>2000)return;
  this.startupRttMs=roundTripMs;
  this.floor=Math.max(this.floor,Math.min(8,Math.ceil(roundTripMs/(2*(1000/60)))));
 }
 observe(issuedLead:number,issuedTick:number,reply:unknown):void{
  const r=reply as {ok?:boolean;result?:string;serverTick?:number}|undefined;
  if(!r||!((r.ok===true&&['accepted','duplicate'].includes(r.result??''))||(r.ok===false&&['too-old','too-future'].includes(r.result??'')))||!Number.isSafeInteger(r.serverTick)||r.serverTick!<0||!Number.isSafeInteger(issuedTick)||!Number.isInteger(issuedLead)||issuedLead<2||issuedLead>8)return;
  const age=r.serverTick!-issuedTick;if(Math.abs(age)>120)return;this.observations++;
  // Aim for at most four ticks old on arrival, leaving eight ticks of the
  // existing twelve-tick late window for bursts. Stale acknowledgements use
  // their original issue margin, so concurrent replies cannot compound it.
  // Caller supplies first-attempt receipts only; retries include extra transit.
  // Eight is the existing future allowance, not a widened server deadline.
  const needed=Math.min(8,issuedLead+age-4);
  if(needed>this.floor&&needed>this.base){this.floor=needed;this.adjustments++;}
 }
 reset():void{this.startupRttMs=undefined;this.floor=0;this.base=6;this.observations=0;this.adjustments=0;}
 status(){return {lead:this.target(this.base),observations:this.observations,adjustments:this.adjustments,maxLead:8,startupRttMs:this.startupRttMs};}
}
