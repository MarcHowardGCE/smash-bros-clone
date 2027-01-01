function analyzeDisplayed(d,start){
 const frames=(d.displayedCorrections??[]).filter(f=>f.time>=start),actors=frames.flatMap(f=>f.actors),pairs=frames.flatMap(f=>f.pairs);
 const contact=actors.filter(a=>[a.previousState,a.correctedState,a.currentState].some(s=>['GRAB_HOLDING','HITSTUN','ATTACK','AIR_ATTACK','SHIELD'].includes(s)));
 const max=a=>a.length?Math.max(...a):0;
 return {frames:frames.length,actorSamples:actors.length,max:max(actors.map(a=>a.distance)),contactStateMax:max(contact.map(a=>a.distance)),heldPairSamples:pairs.length,heldPairRelativeMax:max(pairs.map(p=>p.relativeCorrection).filter(Number.isFinite)),historyUnavailable:d.historyUnavailable??0,
  decompositionErrors:actors.filter(a=>Math.abs(a.displayedX-a.dx-a.motionX)>1e-6||Math.abs(a.displayedY-a.dy-a.motionY)>1e-6).length};
}
exports.analyzeDisplayed=analyzeDisplayed;
/** Diagnose causal late discovery separately from a renderer dropping available hitlag. */
function analyzeHitlag(d){
 const contacts=d.effectPackets.flatMap(p=>p.hits.map((h,ordinal)=>({epoch:p.epoch,tick:p.tick,ordinal,...h}))).map(hit=>{
  const candidates=d.predictedHits.filter(p=>p.tick===hit.tick&&p.ordinal===hit.ordinal&&p.attackerId===hit.attackerId&&p.defenderId===hit.defenderId&&p.moveId===hit.moveId&&(!p.epoch||!hit.epoch||p.epoch===hit.epoch));
  const compatible=candidates.filter(p=>p.damage===hit.damage&&p.knockbackMagnitude===hit.knockbackMagnitude);
  const measured=p=>[p.contactHitlag,p.discoveryHitlag].every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite));
  const discovery=compatible.find(p=>signature(p)===signature(hit)&&measured(p))??compatible.find(measured)??compatible.find(p=>signature(p)===signature(hit))??compatible[0];
  if(!discovery)return {tick:hit.tick,move:hit.moveId,classification:candidates.length?'revised-payload-unmeasured':'unobserved',candidateVersions:candidates.length};
  const geometryChanged=discovery.worldX!==hit.worldX||discovery.worldY!==hit.worldY;
  const geometryDelta={x:hit.worldX-discovery.worldX,y:hit.worldY-discovery.worldY};
  const known=measured(discovery);
  const initial=known?Math.max(...discovery.contactHitlag):null,remaining=known?Math.max(...discovery.discoveryHitlag):null;
  const frame=d.frames.find(f=>f.time>=discovery.time&&f.time<=discovery.time+50&&f.tick===discovery.seenAtHead);
  const shown=!!frame?.players.some(p=>[hit.attackerId,hit.defenderId].includes(p.id)&&p.hitlag>0);
  const replayFrame=known&&d.frames.find(f=>f.time>=discovery.time&&f.time<=discovery.time+600&&f.players.some(p=>[hit.attackerId,hit.defenderId].includes(p.id)&&p.presentedTick>=hit.tick&&p.presentedTick<hit.tick+initial&&p.hitlag>0));
  const classification=remaining===0&&replayFrame?'recovery-shown':!known?'unmeasured':initial===0?'no-hitlag':remaining>0?(shown?'available-shown':'available-missed'):'expired-before-discovery';
  return {tick:hit.tick,move:hit.moveId,ageTicks:discovery.seenAtHead-hit.tick,initial,remaining,shown,recoveryShown:!!replayFrame,geometryChanged,geometryDelta,candidateVersions:candidates.length,classification};
 });
 return {contacts,counts:Object.fromEntries(['recovery-shown','available-shown','available-missed','expired-before-discovery','no-hitlag','unmeasured','revised-payload-unmeasured','unobserved'].map(k=>[k,contacts.filter(c=>c.classification===k).length]))};
}
exports.analyzeHitlag=analyzeHitlag;
function analyzeRetention(d){
 const contacts=d.effectPackets.flatMap(p=>p.hits.map((hit,ordinal)=>{
  const rows=(d.contactRetention??[]).filter(r=>r.tick===p.tick&&r.ordinal===ordinal&&r.attackerId===hit.attackerId&&r.defenderId===hit.defenderId&&r.moveId===hit.moveId&&(!r.epoch||!p.epoch||r.epoch===p.epoch));
  const timing=rows.find(r=>r.event&&Array.isArray(r.contactHitlag)&&r.contactHitlag.length===2&&r.contactHitlag.every(Number.isFinite));
  const first=rows.find(r=>r.checkpoint&&r.event),confirmation=rows.find(r=>r.confirmedContact);
  return {tick:p.tick,ordinal,move:hit.moveId,records:rows.length,firstPhase:first?.phase,firstHitlag:first?.contactHitlag,timingCaptured:!!timing,timingWithoutCheckpoint:!!timing&&!timing.checkpoint,checkpointCaptured:!!first,checkpointLaterPruned:!!first&&rows.some(r=>r.time>=first.time&&!r.checkpoint),outputLaterRemoved:rows.some(r=>!r.output),confirmationCheckpoint:confirmation?.checkpoint,confirmationOutput:confirmation?.output};
 }));
 return {contacts,rows:d.contactRetention?.length??0,captured:contacts.filter(c=>c.checkpointCaptured).length,timingCaptured:contacts.filter(c=>c.timingCaptured).length,timingWithoutCheckpoint:contacts.filter(c=>c.timingWithoutCheckpoint).length,pruned:contacts.filter(c=>c.checkpointLaterPruned).length,outputRemoved:contacts.filter(c=>c.outputLaterRemoved).length,missing:contacts.filter(c=>!c.checkpointCaptured).length};
}
exports.analyzeRetention=analyzeRetention;

const pct=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]:null;
const signature=e=>JSON.stringify([e.attackerId,e.defenderId,e.moveId,e.damage,e.knockbackMagnitude,e.worldX,e.worldY]);
exports.analyze=(d,index,start)=>{
 const frames=d.frames.filter(f=>f.time>=start),shifts=d.corrections.filter(c=>c.time>=start).map(c=>c.max),pairs=d.pairs.filter(p=>p.time>=start),residual=pairs.map(p=>p.residual).filter(Number.isFinite),used=new Set();
 const delivered=d.effectPackets.flatMap(p=>p.hits.map((h,i)=>({key:p.tick+'/'+i,tick:p.tick,time:p.time,...h})));
 const effects=d.playedEffects.map(e=>{
  const event=delivered.find(p=>!used.has(p.key)&&signature(p)===signature(e));if(!event)return {unmatched:true};used.add(event.key);
  const wire=d.wireEffects.find(p=>p.tick===event.tick),predicted=d.predictedHits.find(p=>p.tick===event.tick&&p.attackerId===e.attackerId&&p.defenderId===e.defenderId&&p.moveId===e.moveId);
  const before=d.frames.findLast(f=>f.time<=e.time),owner=e.ownerShown??before?.players.find(p=>p.id===e.attackerId);
  const firstFrame=predicted&&d.frames.find(f=>f.time>=predicted.time);
  return {tick:event.tick,move:e.moveId,poseTriggeredByCallback:e.pairedPoseTriggered===true,deliveryToPlayMs:e.time-event.time,wireToPlayMs:wire?e.time-wire.time:null,predictionToPlayMs:predicted?e.time-predicted.time:null,predictionSeenBehindHead:predicted&&firstFrame?firstFrame.tick-event.tick:null,ownerMoveAtCallback:owner?.currentMoveId??owner?.move,victimState:e.shown?.state,victimFrame:e.shown?.stateFrame,beforeClip:e.beforeArt?.clip,pairedCallbackAfterMove:(e.moveId==='PUMMEL'||e.moveId.endsWith('_THROW'))&&(owner?.currentMoveId??owner?.move)!==e.moveId};
 });
 const gaps=frames.slice(1).map((f,i)=>f.time-frames[i].time);let freezeChecks=0,freezeViolations=0,poseChangesDuringFreeze=0;
 for(let i=1;i<frames.length;i++){const a=frames[i-1],b=frames[i];if(b.tick!==a.tick+1)continue;
  for(const p of b.players){const previous=a.players.find(q=>q.id===p.id);if(!previous||previous.hitlag<=1||p.hitlag<=0||p.state!==previous.state)continue;
   freezeChecks++;if(p.frame!==previous.frame)freezeViolations++;if(p.drawing?.frameRect!==previous.drawing?.frameRect)poseChangesDuringFreeze++;
  }
 }
 const times=key=>effects.map(e=>e[key]).filter(Number.isFinite);
 const laneOrders=new Map();let overtakes=0;for(const p of d.deliveryPackets??[]){const lane=p.lane??'down',previous=laneOrders.get(lane)??-Infinity,value=p.order??p.receivedAt;if(value<previous)overtakes++;laneOrders.set(lane,value);}
 return {deliveryOrdering:{packets:d.deliveryPackets?.length??0,overtakes},retentionEvidence:analyzeRetention(d),hitlagEvidence:analyzeHitlag(d),displayed:analyzeDisplayed(d,start),seat:index,seconds:(frames.at(-1).time-frames[0].time)/1000,frames:frames.length,frameGapP95:pct(gaps,.95),correctionCount:shifts.length,correctionP95:pct(shifts,.95),correctionMax:shifts.length?Math.max(...shifts):0,effects,packetHitCount:delivered.length,uniquePacketHits:new Set(delivered.map(e=>e.key)).size,playedCount:d.playedEffects.length,unmatchedCallbacks:effects.filter(e=>e.unmatched).length,deliveryToPlayP95:pct(times('deliveryToPlayMs'),.95),predictionToPlayP95:pct(times('predictionToPlayMs'),.95),wireToPlayP95:pct(times('wireToPlayMs'),.95),pairedCallbacksAfterMove:effects.filter(e=>e.pairedCallbackAfterMove).length,poseRestartsAfterMove:effects.filter(e=>e.pairedCallbackAfterMove&&e.poseTriggeredByCallback).length,idleReactionFrames:frames.filter(f=>f.players.some(p=>p.state==='IDLE'&&['throw_victim','pummel_victim'].includes(p.drawing?.clip))).length,timelineReactionFrames:frames.filter(f=>f.players.some(p=>p.poseCue)).length,hitlagFrames:frames.filter(f=>f.players.some(p=>p.hitlag>0)).length,freezeChecks,freezeViolations,poseChangesDuringFreeze,shieldImpactFrames:frames.filter(f=>f.players.some(p=>p.shieldReaction==='hit')).length,pairFrames:pairs.length,incoherentPairFrames:pairs.filter(p=>p.victimState!=='GRAB_HOLDING').length,socketSamples:residual.length,socketResidualP95:pct(residual,.95),socketResidualMax:residual.length?Math.max(...residual):null,clips:[...new Set(pairs.flatMap(p=>[p.holderArt?.clip,p.victimArt?.clip]))],missingArtFrames:frames.filter(f=>f.players.some(p=>!p.art)).length};
};
