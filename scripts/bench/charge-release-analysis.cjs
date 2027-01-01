exports.analyze=(samples,checks)=>{
 const errors=[],trials=checks.map(c=>{
  const rows=samples.filter(s=>s.phase===c.name).sort((a,b)=>a.tick-b.tick),releases=[];let prior;
  for(const s of rows){
   const ownerFlag=c.owner==='face'?'faceAttackHeld':'rightStickHeld',e=s.entry,a=s.applied;
   if(s.input[ownerFlag]&&e&&a&&e.move===a.move&&['FORWARD_SMASH','UP_SMASH','DOWN_SMASH'].includes(e.move)){
    if(e.source==='released'&&(!prior||prior.input[ownerFlag]))errors.push({name:c.name,tick:s.tick,reason:'premature-owner-release',entry:e,applied:a});
    if(e.source===c.owner&&e.charge>0&&e.charge<60&&!(s.input.pressed&16)&&(a.source!==c.owner||a.charge!==e.charge+1))errors.push({name:c.name,tick:s.tick,reason:'held-owner-not-charging',entry:e,applied:a});
   }
   for(const source of ['face','stick']){
    const field=source==='face'?'faceAttackHeld':'rightStickHeld';
    if(prior?.input[field]&&!s.input[field]){
     const e=s.entry,a=s.applied,ownerHeld=!!s.input[c.owner==='face'?'faceAttackHeld':'rightStickHeld'];
     const active=e&&a&&e.move===a.move&&['FORWARD_SMASH','UP_SMASH','DOWN_SMASH'].includes(e.move);
     const expected=source===c.owner?'stop':'continue';
     const valid=active&&(expected==='stop'?a.source==='released'&&a.charge===e.charge:ownerHeld&&e.source===c.owner&&a.source===c.owner&&a.charge===Math.min(60,e.charge+1));
     releases.push({source,expected,tick:s.tick,seq:s.seq,entry:e,applied:a,ownerHeld,valid});if(!valid)errors.push({name:c.name,source,tick:s.tick,expected,entry:e,applied:a,ownerHeld});
    }
   }
   prior=s;
  }
  if(c.kind==='auto'){
   const maxCharge=Math.max(0,...rows.map(s=>s.applied?.charge??0)),active=rows.some(s=>s.applied?.charge===60&&(s.applied.active||s.applied.hit)),idleHeld=rows.some(s=>s.applied?.state==='IDLE'&&s.input[c.owner==='face'?'faceAttackHeld':'rightStickHeld']);
   // Post-execution cleanup releases are not releases of an active charge.
   for(let i=errors.length-1;i>=0;i--)if(errors[i].name===c.name&&errors[i].expected)errors.splice(i,1);
   if(maxCharge!==60||rows.some(s=>s.applied?.charge>60)||!active||!idleHeld)errors.push({name:c.name,reason:'full-charge-cap-or-execution',maxCharge,active,idleHeld});
   return {name:c.name,owner:c.owner,kind:'auto',maxCharge,active,idleHeld};
  }
  const ownerReleases=releases.filter(r=>r.source===c.owner),otherReleases=releases.filter(r=>r.source!==c.owner);
  // If the owner releases first, the other source later releases an already-ended charge.
  // That final release must preserve the released latch; it cannot resume charging.
  for(const r of otherReleases)if(c.first===c.owner&&r.entry?.source==='released'&&r.applied?.source==='released'&&r.applied?.charge===r.entry.charge){r.valid=true;const i=errors.findIndex(e=>e.name===c.name&&e.source===r.source&&e.tick===r.tick);if(i>=0)errors.splice(i,1);}
  if(ownerReleases.length!==1||otherReleases.length!==1)errors.push({name:c.name,reason:'expected-one-release-per-source',ownerReleases:ownerReleases.length,otherReleases:otherReleases.length});
  return {name:c.name,owner:c.owner,first:c.first,maxCharge:Math.max(0,...rows.map(s=>s.applied?.charge??0)),releases};
 });return {passed:checks.length>0&&!errors.length,trials,errors};
};

exports.analyzeObservers=(traces,checks,statuses,semantics)=>{
 const errors=[],views=[];
 for(const c of checks){
  const own=traces[c.seat].samples.filter(s=>s.phase===c.name),ownerId=statuses[c.seat].id,first=own.find(s=>s.applied?.source===c.owner&&s.applied?.move),ownerFlag=c.owner==='face'?'faceAttackHeld':'rightStickHeld';
  const end=c.kind==='auto'?own.find(s=>s.applied?.state==='IDLE'&&s.input[ownerFlag])?.tick:semantics.trials.find(t=>t.name===c.name)?.releases.find(e=>e.source===c.owner)?.tick;
  if(!first||!Number.isFinite(end)){errors.push({name:c.name,reason:'missing-owner-timeline'});continue;}
  for(let seat=0;seat<traces.length;seat++){
   if(seat===c.seat)continue;let seen=false,shown=0;const premature=[];let stop;
   for(const f of traces[seat].frames.filter(f=>f.phase===c.name)){
    const p=f.players.find(p=>p.id===ownerId),tick=p?.presentedTick??f.tick;if(!p||tick<first.tick)continue;
    if(p.source===c.owner&&p.charge>0&&p.frame-p.charge<=4){seen=true;shown++;}
    const ended=p.source==='released'&&p.charge<60||p.state==='IDLE';
    if(seen&&ended&&tick<end)premature.push({tick,charge:p.charge,state:p.state,source:p.source});
    if(seen&&ended&&tick>=end&&stop===undefined)stop=tick;
   }
   const passed=seen&&!premature.length&&stop!==undefined&&stop-end<=60;views.push({name:c.name,observer:seat,ownerSeat:c.seat,shownChargingFrames:shown,ownerEndTick:end,firstObservedEndTick:stop,delayTicks:stop===undefined?null:stop-end,premature,passed});if(!passed)errors.push({name:c.name,observer:seat,reason:!seen?'charging-not-observed':premature.length?'premature-release':'end-not-observed-within-replay-bound',premature});
  }
 }
 return {passed:checks.length>0&&!errors.length,views,errors};
};
