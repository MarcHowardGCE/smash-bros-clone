const same=(a,b)=>a.tick===b.tick&&a.ordinal===b.ordinal&&a.attackerId===b.attackerId&&a.defenderId===b.defenderId&&a.moveId===b.moveId&&a.damage===b.damage&&a.knockbackMagnitude===b.knockbackMagnitude&&(!a.epoch||!b.epoch||a.epoch===b.epoch);
const quantile=(a,q)=>{if(!a.length)return null;const s=[...a].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor(q*(s.length-1)))];};
exports.analyze=(traces)=>traces.map((d,seat)=>{
 const contacts=d.effectPackets.flatMap(p=>p.hits.map((h,ordinal)=>({...h,tick:p.tick,ordinal,epoch:p.epoch}))).map(hit=>{
  const first=(d.contactAvailability??[]).filter(a=>same(a,hit)).sort((a,b)=>a.time-b.time)[0],render=(d.predictedHits??[]).filter(a=>same(a,hit)).sort((a,b)=>a.time-b.time)[0];
  const mask=hit.moveId.endsWith('_THROW')?2059:16;
  const source=traces.flatMap(t=>t.inputSamples.map(s=>({...s,origin:t.origin}))).filter(s=>s.playerId===hit.attackerId&&s.tick<=hit.tick&&s.tick>=hit.tick-45&&(s.pressed&mask)).sort((a,b)=>b.tick-a.tick)[0];
  const relay=source&&(d.commandRelays??[]).filter(c=>c.playerId===source.playerId&&c.tick===source.tick).sort((a,b)=>a.time-b.time)[0];
  const initial=render?.contactHitlag?.length===2&&render.contactHitlag.every(Number.isFinite)?Math.max(...render.contactHitlag):null;
  const frozenKnown=!!first&&first.remaining?.length===2&&first.remaining.every(Number.isFinite);
  const localId=d.inputSamples[0]?.playerId;
  return {tick:hit.tick,move:hit.moveId,role:hit.attackerId===localId?'owner':hit.defenderId===localId?'defender':'observer',initialHitlag:initial,noHitlag:initial===0,relayAtOrPastFreezeEnd:initial>0&&relay?relay.head>=hit.tick+initial:null,attackerId:hit.attackerId,defenderId:hit.defenderId,sourceTick:source?.tick,sourceSeq:source?.seq,relayHead:relay?.head,firstSource:first?.source,modelAgeTicks:first?first.head-hit.tick:null,expiredAtFirstModel:frozenKnown&&initial!==null?initial>0&&Math.max(...first.remaining)===0:null,issuedToRelayMs:source&&relay?d.origin+relay.time-(source.sampleWallMs??source.origin+source.sampledAt):null,relayToModelMs:relay&&first?first.time-relay.time:null,modelToRenderMs:first&&render?render.time-first.time:null,relayWasAfterModel:!!relay&&!!first&&relay.time>first.time,measured:!!source&&!!relay&&!!first&&!!render};
 });
 const measured=contacts.filter(c=>c.measured),residence=(d.packetTransits??[]).filter(p=>p.direction==='down-event'&&p.event==='canonical:command').map(p=>p.deliveredAt-p.queuedAt);
 return {seat,contacts,summary:{contacts:contacts.length,measured:measured.length,unknown:contacts.length-measured.length,expiredAtFirstModel:contacts.filter(c=>c.expiredAtFirstModel===true).length,issuedToRelayP50Ms:quantile(measured.map(c=>c.issuedToRelayMs),.5),issuedToRelayP95Ms:quantile(measured.map(c=>c.issuedToRelayMs),.95),relayToModelP95Ms:quantile(measured.filter(c=>!c.relayWasAfterModel).map(c=>c.relayToModelMs),.95),modelToRenderP95Ms:quantile(measured.map(c=>c.modelToRenderMs),.95),relayAfterModel:measured.filter(c=>c.relayWasAfterModel).length,commandDelaySamples:residence.length,commandDelayP95Ms:quantile(residence,.95)}};
});
