const stats=a=>({n:a.length,p50:quantile(a,.5),p95:quantile(a,.95),max:a.length?Math.max(...a):null,total:a.reduce((n,v)=>n+v,0)});
const quantile=(a,p)=>a.length?[...a].sort((a,b)=>a-b)[Math.min(a.length-1,Math.floor(a.length*p))]:null;
exports.install=(Authority,lateTicks,phaseHook)=>{
 if(![12,16].includes(lateTicks))throw Error('Private late-window experiment requires12 or16');
 const originalStep=Authority.prototype.step,originalReceive=Authority.prototype.receive,wrapped=new WeakSet();let rows=[],receipts=[],phase='setup';
 const current=()=>phaseHook?.()??phase;
 Authority.prototype.step=function(...args){
  if(!('lateTicks'in this)||!this.model?.reconcileInputs)throw Error('Authority probe layout changed');
  this.lateTicks=lateTicks;
  if(!wrapped.has(this)){wrapped.add(this);const reconcile=this.model.reconcileInputs.bind(this.model);this.model.reconcileInputs=(...args)=>{const start=performance.now(),result=reconcile(...args);rows.push({phase:current(),kind:'replay',ms:performance.now()-start,ticks:result.replayedTicks,status:result.status});return result;};}
  const start=performance.now(),result=originalStep.apply(this,args);rows.push({phase:current(),kind:'step',ms:performance.now()-start,logical:this.logicalTick,settled:this.settledTick,lag:this.logicalTick-this.settledTick});for(const output of result.events)rows.push({phase:current(),kind:'event',tick:output.tick,logical:this.logicalTick,age:this.logicalTick-output.tick,hits:output.hits.length,kos:output.kos.length});return result;
 };
 Authority.prototype.receive=function(owner,packet){const result=originalReceive.call(this,owner,packet);if(packet?.input&&(packet.input.pressed||packet.input.released))receipts.push({phase:current(),owner,tick:packet.tick,seq:packet.seq,pressed:packet.input.pressed,released:packet.input.released,age:this.logicalTick-packet.tick,result});return result;};
 const summarize=selected=>{const steps=selected.filter(r=>r.kind==='step'),replays=selected.filter(r=>r.kind==='replay'),events=selected.filter(r=>r.kind==='event');return {stepMs:stats(steps.map(r=>r.ms)),settledLagTicks:stats(steps.map(r=>r.lag)),replayMs:stats(replays.map(r=>r.ms)),replayedTicks:stats(replays.map(r=>r.ticks)),replayFailures:replays.filter(r=>r.status!=='replayed'),eventAgeTicks:stats(events.map(r=>r.age)),events};};
 return {reset(name){rows=[];receipts=[];phase=name;},summary(){return {lateTicks,...summarize(rows),byPhase:Object.fromEntries([...new Set(rows.map(r=>r.phase))].map(phase=>[phase,summarize(rows.filter(r=>r.phase===phase))])),edgeReceipts:receipts};},restore(){Authority.prototype.step=originalStep;Authority.prototype.receive=originalReceive;}};
};
