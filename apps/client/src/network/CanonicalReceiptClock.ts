import type {CanonicalInputClock,InputEpochOffer} from '@smash/engine';
/** Correlated first-attempt receipts provide additional causal clock bounds.
 * Caller must reject stale epochs/retries. Local send/receive times are trusted;
 * reflected timestamps are ignored. Zero processing time keeps the RTT bound
 * conservative when command receipts do not report processing duration. */
export function observeReceiptClock(clock:CanonicalInputClock,offer:Pick<InputEpochOffer,'epoch'|'generation'>,
 sentMs:number,receivedMs:number,reply:unknown,initialize=false):boolean{
 const r=reply as {ok?:boolean;result?:string;serverTick?:number}|null;
 if(!r||!((r.ok===true&&['accepted','duplicate'].includes(r.result??''))||
  (r.ok===false&&['too-old','too-future'].includes(r.result??'')))||
  !Number.isSafeInteger(r.serverTick)||r.serverTick!<0||!Number.isFinite(sentMs)||sentMs<0||
  !Number.isFinite(receivedMs)||receivedMs<sentMs||receivedMs-sentMs>2000)return false;
 clock.observeReceipt({epoch:offer.epoch,generation:offer.generation,clientSentMs:sentMs,clientReceivedMs:receivedMs,
  serverTick:r.serverTick!,serverProcessingMs:0},initialize,r.ok===false&&r.result==='too-future');return true;
}
