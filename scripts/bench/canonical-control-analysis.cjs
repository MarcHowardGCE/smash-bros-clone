const key=x=>[x.playerId??x.owner,x.tick,x.seq].join('|');
exports.verifyControlEdges=(samples,receipts,checks)=>{
 const accepted=new Set(receipts.filter(r=>r.ok===true||['accepted','duplicate'].includes(r.result)).map(key)),previous=new Map(),edges=[];
 for(const s of samples){const prior=previous.get(s.playerId);previous.set(s.playerId,s);if(!s.phase||s.phase==='outside-workload'||s.phase==='settle')continue;
  const split=prior&&(Boolean(prior.faceAttackHeld)!==Boolean(s.faceAttackHeld)||Boolean(prior.rightStickHeld)!==Boolean(s.rightStickHeld));
  if(s.pressed||s.released||split)edges.push({...s,accepted:accepted.has(key(s)),splitSourceEdge:!!split});
 }
 const missingPhases=checks.filter(c=>!edges.some(e=>e.phase===c.name)).map(c=>c.name),unaccepted=edges.filter(e=>!e.accepted);
 return {passed:checks.length>0&&edges.length>0&&missingPhases.length===0&&unaccepted.length===0,total:edges.length,splitSourceEdges:edges.filter(e=>e.splitSourceEdge).length,missingPhases,unaccepted,byPhase:checks.map(c=>({name:c.name,edges:edges.filter(e=>e.phase===c.name).length})),edges};
};
