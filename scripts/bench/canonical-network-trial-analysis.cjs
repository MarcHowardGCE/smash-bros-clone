const key=p=>JSON.stringify([p.owner??p.playerId,p.tick,p.seq]);
exports.summarizeReceipts=(receipts,samples)=>{
 const sampled=new Map(samples.map(s=>[key(s),s])),accepted=new Set(receipts.filter(r=>r.ok===true).map(key));
 const rows=receipts.map(r=>({...r,sample:sampled.get(key(r)),receiptAgeTicks:r.serverTick-r.tick,sampledPhase:sampled.get(key(r))?.phase??'outside-workload',recovered:accepted.has(key(r))}));
 return {unacknowledgedMessagesObserved:receipts.filter(r=>r.hadAck===false).length,replayEdges:samples.filter(s=>s.phase==='replay'&&(s.pressed||s.released)).map(sample=>{const attempts=receipts.filter(r=>key(r)===key(sample));return {...sample,accepted:attempts.some(r=>r.ok===true),attempts};}),counts:Object.fromEntries([...new Set(rows.map(r=>r.result))].map(result=>[result,rows.filter(r=>r.result===result).length])),rejectedEdges:rows.filter(r=>r.ok===false&&r.pressed),phases:Object.fromEntries(['platform','replay','movement','attack','settle','outside-workload'].map(phase=>{const all=rows.filter(r=>r.sampledPhase===phase),rejected=all.filter(r=>r.ok===false);return [phase,{samples:all.length,rejected:rejected.length,rejectedButtonEdges:rejected.filter(r=>r.pressed||r.released),unrecoveredButtonEdges:rejected.filter(r=>(r.pressed||r.released)&&!r.recovered),heldRejections:rejected.filter(r=>!r.pressed&&!r.released).length}];}))};
};
exports.platformSummary=(d,actor)=>{
 const frames=d.frames.filter(f=>f.phase==='platform'),first=frames[0]?.players.find(p=>p.id===actor),last=frames.at(-1)?.players.find(p=>p.id===actor);
 const corrections=d.displayedCorrections.filter(f=>f.phase==='platform').flatMap(f=>f.actors).filter(a=>a.id===actor&&!a.local),vertical=corrections.map(a=>Math.abs(a.visibleCorrectionY)),horizontal=corrections.map(a=>Math.abs(a.visibleCorrectionX));
 const renderedSteps=frames.slice(1).map((f,i)=>{const a=f.players.find(p=>p.id===actor),b=frames[i].players.find(p=>p.id===actor);return a&&b?Math.abs(a.y-b.y):0;});
 return {maxRenderedVerticalStep:Math.max(0,...renderedSteps),frames:frames.length,remoteCorrectionSamples:corrections.length,startY:first?.y,endY:last?.y,maxVerticalStep:vertical.length?Math.max(...vertical):0,maxHorizontalStep:horizontal.length?Math.max(...horizontal):0,verticalStepsOver16:vertical.filter(n=>n>16).length};
};
