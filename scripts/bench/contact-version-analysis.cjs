/** Additional strict gate; does not replace the original available-hitlag gate. */
const identity=(a,b)=>a.epoch===b.epoch&&a.tick===b.tick&&a.ordinal===b.ordinal&&a.attackerId===b.attackerId&&a.defenderId===b.defenderId&&a.moveId===b.moveId;
const payload=(a,b)=>a.damage===b.damage&&a.knockbackMagnitude===b.knockbackMagnitude;
const measured=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite);
const validActor=(v,a)=>{const index=[v.attackerId,v.defenderId].indexOf(a.id);return index>=0&&measured(v.initial)&&a.initial===v.initial[index]&&a.presentedTick>=v.tick&&a.presentedTick<v.tick+a.initial&&a.hitlag>0&&a.hitlag===a.expectedHitlag&&typeof a.state==='string'&&a.state===a.expectedState;};
function analyze(d){
 const schema=d.frames.some(f=>f.contactVersionSchema===1),contacts=[];
 // A frame can discover a replayed contact before the next prepare/authority hook.
 // Its model-version and participant evidence is itself a measured observation.
 const frameFacts=d.frames.filter(f=>f.contactVersionSchema===1).flatMap(f=>(f.contactVersions??[]).filter(v=>v.actors?.some(a=>validActor(v,a))).map(v=>({...v,time:f.time,source:'frame',head:f.tick,contactHitlag:v.initial,remaining:[v.attackerId,v.defenderId].map(id=>v.actors.find(a=>a.id===id&&validActor(v,a))?.hitlag??0)})));
 for(const packet of d.effectPackets)for(const [ordinal,h]of packet.hits.entries()){
  const hit={...h,epoch:packet.epoch,tick:packet.tick,ordinal};
  const versions=[...(d.contactAvailability??[]),...frameFacts].filter(a=>identity(a,hit));
  const matching=versions.filter(a=>payload(a,hit)&&measured(a.contactHitlag)&&measured(a.remaining)).sort((a,b)=>a.time-b.time);
  const first=matching[0],initial=first?Math.max(...first.contactHitlag):undefined;
  const available=matching.find(a=>a.remaining.some((x,index)=>x>0&&Number.isSafeInteger(a.head)&&a.head>=hit.tick&&a.head<hit.tick+a.contactHitlag[index]));
  const start=first?.time??packet.time;
  const frame=first&&d.frames.find(f=>f.time>=start&&f.time<=start+600&&(f.contactVersions??[]).some(v=>identity(v,hit)&&payload(v,hit)&&v.actors?.some(a=>validActor(v,a))));
  const classification=!schema?'unmeasured-frame-versions':!first?'unmeasured-contact-version':initial===0?'no-hitlag':frame?'version-shown':available?'available-version-missed':'expired-before-discovery';
  contacts.push({tick:hit.tick,ordinal,move:hit.moveId,epoch:hit.epoch,damage:hit.damage,knockbackMagnitude:hit.knockbackMagnitude,classification,versions:versions.map(a=>({time:a.time,source:a.source,head:a.head,damage:a.damage,knockbackMagnitude:a.knockbackMagnitude,remaining:a.remaining})),firstAvailableAt:available?.time,shownAt:frame?.time,shownHead:frame?.tick,geometryChanged:!!frame&&(frame.contactVersions??[]).some(v=>identity(v,hit)&&payload(v,hit)&&(v.worldX!==hit.worldX||v.worldY!==hit.worldY))});
 }
 return {schema: schema?1:0,contacts};
}
function verify(views){const missed=[],unknown=[];for(const [seat,v]of views.entries())for(const c of v.contactVersions?.schema===1?v.contactVersions.contacts:[{classification:'unmeasured-frame-versions'}]){if(c.classification==='available-version-missed')missed.push({seat,...c});if(c.classification.startsWith('unmeasured'))unknown.push({seat,...c});}return {passed:views.length>0&&!missed.length&&!unknown.length,missed,unknown};}
exports.analyze=analyze;exports.verify=verify;
