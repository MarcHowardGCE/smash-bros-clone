// Qualify fixture placement independently of local prediction and convergence.
exports.verify=(record,serverOwned)=>{
 const errors=[],up=record.views.flatMap(v=>(v.arrival?.packets??[]).filter(p=>p.lane==='up'));
 if(serverOwned){
  if(!up.length||up.some(p=>p.requestedMs!==0||p.serverOwned!==true))errors.push('Browser also delayed upstream traffic');
  if(!record.serverUplinkTrace?.length)errors.push('Missing server-owned upstream records');
  for(const p of record.serverUplinkTrace??[]){const actual=p.deliveredWallMs-p.queuedWallMs,accounted=p.requestedMs+p.timerLatenessMs+p.fifoWaitMs;
   if(![actual,accounted].every(Number.isFinite)||Math.abs(actual-accounted)>1||p.fifoWaitMs<-.5)errors.push('Unaccounted FIFO residence');
  }
 }else if(record.serverUplinkTrace?.length)errors.push('Unexpected server delay in browser-owned mode');
 return {passed:errors.length===0,serverOwned,browserUpstreamPackets:up.length,serverUpstreamPackets:record.serverUplinkTrace?.length??0,errors};
};
