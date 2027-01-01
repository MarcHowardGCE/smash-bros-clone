const hitlagAtEntry=s=>(s.sampleBoundary==='command-entry'||Object.hasOwn(s,'sampledEntryHitlag'))?s.sampledEntryHitlag:s.sampledHitlag;
exports.analyze=(trace,playerId,acceptedEdges)=>{
 const accepted=new Set(acceptedEdges.filter(e=>e.accepted).map(e=>[e.playerId,e.tick,e.seq].join('|')));
 // Model preparation can advance more than two ticks after dispatch under jitter.
 // Require ordered actual samples while still frozen and accepted original identities.
 const arms=(trace.hitlagArms??[]).map(arm=>{
  const samples=trace.inputSamples.filter(s=>s.playerId===playerId&&s.phase===arm.phase&&(s.pressed&64||s.released&64));let last=-1;
  const matched=arm.edges.map(edge=>{const i=samples.findIndex((s,n)=>n>last&&(edge.afterSeq===undefined||s.seq>edge.afterSeq)&&s.sampledHead>=edge.head&&hitlagAtEntry(s)>0&&(edge.type==='keydown'?s.pressed&64:s.released&64));if(i<0)return null;last=i;const s=samples[i];return {head:s.sampledHead,tick:s.tick,seq:s.seq,hitlag:hitlagAtEntry(s),postTickHitlag:s.sampledHitlag,boundary:(s.sampleBoundary==='command-entry'||Object.hasOwn(s,'sampledEntryHitlag'))?'command-entry':'legacy-post-tick',type:edge.type,accepted:accepted.has([playerId,s.tick,s.seq].join('|'))};});
  const completed=arm.stage===3&&arm.edges.length===3&&arm.edges.map(e=>e.type).join(',')==='keydown,keyup,keydown'&&matched.length===3&&matched.every(e=>e?.accepted);
  return {id:arm.id,phase:arm.phase,stage:arm.stage,completed,unavailable:arm.stage===0,reason:completed?"completed":arm.stage===0?"no-prepared-frozen-sample":"edge-not-sampled-frozen-and-accepted",frozenSamples:arm.frozenSamples,observations:arm.observations,matched};
 });return {arms,completed:arms.filter(a=>a.completed).length,unavailable:arms.filter(a=>a.unavailable).length,failed:arms.filter(a=>!a.completed&&!a.unavailable).length};
};
exports.verify=(combat,acceptedEdges,jitter)=>{
 const views=combat.views.map((v,i)=>exports.analyze({hitlagArms:v.hitlagArms,inputSamples:combat.inputSamples},combat.statuses[i].id,acceptedEdges));
 const completed=views.reduce((n,v)=>n+v.completed,0),failed=views.reduce((n,v)=>n+v.failed,0),unavailable=views.reduce((n,v)=>n+v.unavailable,0),expectedArms=combat.checks.filter(c=>c.hitlagProbe===true||/jab0$/.test(c.name)).length*2;
 return {passed:failed===0&&expectedArms>0&&completed>=(jitter?expectedArms/2:expectedArms),completed,failed,unavailable,expectedArms,views};
};
