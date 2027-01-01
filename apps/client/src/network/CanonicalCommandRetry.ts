type Pending={edge:boolean;bytes:Uint8Array;attempts:number;expiry:ReturnType<typeof setTimeout>;retry?:ReturnType<typeof setTimeout>;hedge?:ReturnType<typeof setTimeout>;onResult?:(result:unknown,attempt:number)=>void};
/** Identical-byte retries, with one optional edge hedge; never re-date commands.
 * All repeats share the three-attempt, 500ms budget and epoch cleanup. Explicit
 * rejections back off50 then150ms so a short authority stall cannot spend all
 * attempts before the unchanged command enters the server acceptance window. */
export class CanonicalCommandRetry{
 private pending=new Set<Pending>();
 readonly metrics={retried:0,hedged:0,exhausted:0,expired:0,untracked:0,tooOld:0,tooOldEdges:0};
 constructor(private readonly emit:(bytes:Uint8Array,ack?:((result:unknown)=>void))=>void){}
 get size(){return this.pending.size;}
 send(bytes:Uint8Array,onResult?:(result:unknown,attempt:number)=>void,hedgeEdges=false):void{
  if(this.pending.size>=32){this.metrics.untracked++;this.emit(bytes);return;}
  const p:Pending={edge:hedgeEdges,bytes:bytes.slice(),attempts:0,onResult,expiry:setTimeout(()=>{this.metrics.expired++;this.finish(p);},500)};
  this.pending.add(p);this.attempt(p);
  if(hedgeEdges&&this.pending.has(p))p.hedge=setTimeout(()=>{
   p.hedge=undefined;
   if(this.pending.has(p)&&p.retry===undefined&&p.attempts<3){this.metrics.hedged++;this.attempt(p);}
  },50);
 }
 clear():void{for(const p of this.pending)this.finish(p);}
 private finish(p:Pending){clearTimeout(p.expiry);if(p.retry!==undefined)clearTimeout(p.retry);if(p.hedge!==undefined)clearTimeout(p.hedge);this.pending.delete(p);}
 private attempt(p:Pending):void{
  if(!this.pending.has(p)||p.attempts>=3)return;
  const attempt=++p.attempts;if(attempt>1)this.metrics.retried++;
  let answered=false;
  try{this.emit(p.bytes.slice(),result=>{
   if(answered||!this.pending.has(p))return;answered=true;p.onResult?.(result,attempt);
   const r=result as {ok?:boolean;result?:string}|null;
   if(r?.ok===false&&r.result==='too-old'){this.metrics.tooOld++;if(p.edge)this.metrics.tooOldEdges++;}
   if(r?.ok===false&&r.result==='too-future'){
    if(p.attempts<3){if(p.retry===undefined)p.retry=setTimeout(()=>{p.retry=undefined;this.attempt(p);},p.attempts===1?50:150);return;}
    this.metrics.exhausted++;
   }
   this.finish(p);
  });}catch{this.finish(p);}
 }
}
