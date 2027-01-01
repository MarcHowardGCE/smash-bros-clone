const signature=h=>JSON.stringify([h.attackerId,h.defenderId,h.moveId,h.damage,h.knockbackMagnitude,h.worldX,h.worldY]);
exports.analyze=d=>{
 const events=new Map(),conflicts=[];let duplicatePackets=0;
 for(const packet of d.effectPackets)for(const [ordinal,h] of packet.hits.entries()){
  const key=JSON.stringify([packet.epoch,packet.tick,ordinal]),prior=events.get(key);
  if(prior){duplicatePackets++;if(signature(prior)!==signature(h))conflicts.push(key);}else events.set(key,{...h,key,tick:packet.tick});
 }
 const pending=[...events.values()],unmatched=[];
 for(const h of d.playedEffects){const index=pending.findIndex(e=>signature(e)===signature(h)&&(!Number.isFinite(h.presentation?.tick)||e.tick===h.presentation.tick));if(index<0)unmatched.push(h);else pending.splice(index,1);}
 let pairFrames=0,incoherentPairs=0,freezeViolations=0,idleReactionFrames=0,guardFrames=0,groupFrames=0,overlapFrames=0;
 for(let i=0;i<d.frames.length;i++){
  const f=d.frames[i],previous=d.frames[i-1];const guard=f.players.some(p=>p.presentedTick<f.tick&&p.presentedPositionTick===f.tick),group=f.players.some(p=>p.presentedPositionTick<f.tick);if(guard)guardFrames++;if(group)groupFrames++;if(guard&&group)overlapFrames++;
  for(const p of f.players){
   if(p.isGrabbing&&p.grabbedPlayerId){pairFrames++;const victim=f.players.find(v=>v.id===p.grabbedPlayerId);if(!victim||victim.state!=='GRAB_HOLDING')incoherentPairs++;}
   const drawing=JSON.stringify(p.drawing?.frameRect),before=previous?.players.find(v=>v.id===p.id);
   if(before&&f.tick===previous.tick+1&&before.hitlag>1&&p.hitlag>0&&p.state===before.state&&p.move===before.move&&p.percent===before.percent&&p.shieldHealth===before.shieldHealth&&(p.frame!==before.frame||drawing!==JSON.stringify(before.drawing?.frameRect)))freezeViolations++;
   if(p.state==='IDLE'&&/throw.victim|pummel.victim/.test(p.drawing?.clip??''))idleReactionFrames++;
  }
 }
 return {uniqueContacts:events.size,duplicatePackets,conflictingPackets:conflicts.length,unmatchedCallbacks:unmatched.length,missingCallbacks:pending.length,pairFrames,incoherentPairs,freezeViolations,idleReactionFrames,guardFrames,groupFrames,overlapFrames,passed:!conflicts.length&&!unmatched.length&&!pending.length&&!incoherentPairs&&!freezeViolations&&!idleReactionFrames};
};
if(require.main===module){
 const fs=require('node:fs'),files=process.argv.slice(2);if(!files.length)throw Error('Usage: node canonical-sustained-analysis.cjs sustained-seatN.json [...]');
 for(const file of files){const result=exports.analyze(JSON.parse(fs.readFileSync(file,'utf8')));console.log(JSON.stringify({file,...result}));if(!result.passed)process.exitCode=1;}
}
