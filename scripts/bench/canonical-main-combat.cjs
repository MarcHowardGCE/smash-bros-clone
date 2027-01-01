const assert=require('node:assert/strict');
exports.run=async(pages,out,onPhase=()=>{})=>{
 const state=p=>p.evaluate(()=>window.combatState());
 const phase=async name=>{onPhase(name);for(const p of pages)await p.evaluate(name=>window.combatPhase=name,name);};
 let failure,platformProbe={},checks=[],start=Date.now();
 try{
 const move=async(p,x)=>{for(let n=0;n<45;n++){const s=await state(p),a=s.players.find(a=>a.id===s.id);if(a.y<460){await p.keyboard.press('ArrowDown',{delay:180});await p.waitForTimeout(250);continue;}const gap=x-a.x;if(Math.abs(gap)<5)return;await p.keyboard.press(gap>0?'ArrowRight':'ArrowLeft',{delay:Math.min(130,Math.max(18,Math.abs(gap)*2))});await p.waitForTimeout(300);}throw Error('Native positioning failed');};
 if(pages.length===4){await move(pages[2],230);await move(pages[3],1050);}
 for(const p of pages)await p.evaluate(()=>{for(const key of ['frames','predictedHits','effectPackets','playedEffects','commandRelays','displayedCorrections','keys','packetDelivery','impactFrames','inputSamples','packetTransits','probeReplies','replayPulses','pacing','clockChanges'])window.mainCombat[key]=[];});
 start=Date.now();await phase('platform');
 const platformBefore=await state(pages[0]),probeActor=platformBefore.players.find(p=>p.id===platformBefore.id);
 assert(probeActor.y<460,'Platform drop probe must start above the main floor');
 await pages[0].keyboard.press('ArrowDown',{delay:180});await pages[0].waitForFunction(()=>{const s=window.combatState();return s.players.find(p=>p.id===s.id)?.y>=470;},null,{timeout:2500});await pages[0].waitForTimeout(650);
 const platformAfter=await state(pages[0]);platformProbe={beforeY:probeActor.y,afterY:platformAfter.players.find(p=>p.id===platformAfter.id).y};
 if(process.env.ETH_REPLAY_DIRECTIONS==='1'){
  const bases=(process.env.ETH_MAIN_UPLINKS??'30').split(',').map(Number),role=bases[1]>bases[0]?1:0,actor=pages[role],code=role===0?'ArrowRight':'ArrowLeft',bit=role===0?2:1;
  await phase('replay');
  for(let n=0;n<3;n++){const id='lost-direction-'+role+'-'+n;await actor.evaluate(({code,bit,id})=>window.armReplayPulse(code,bit,id),{code,bit,id});await actor.keyboard.down(code);await actor.waitForFunction(id=>window.mainCombat.replayPulses.some(p=>p.id===id),id,{timeout:2000});await actor.keyboard.up(code);await actor.waitForTimeout(650);}
 }
 for(let role=0;role<2;role++){
  const a=pages[role],b=pages[1-role];
  for(let n=0;n<6;n++){
   await phase('movement');await move(a,role?660:630);await move(b,role?635:655);await a.waitForTimeout(450);
   let s=await state(a),owner=s.players.find(p=>p.id===s.id),victim=s.players.find(p=>p.slotIndex===1-role);const facing=victim.x>owner.x?1:-1;
   if(owner.facing!==facing){await a.keyboard.press(facing>0?'ArrowRight':'ArrowLeft',{delay:45});await a.waitForTimeout(400);}
   await phase('attack');s=await state(a);const before=s.players.find(p=>p.slotIndex===1-role).percent,at=await a.evaluate(()=>performance.now());
   await a.keyboard.press('KeyZ',{delay:55});await a.waitForFunction(({slot,before})=>window.combatState().players.some(p=>p.slotIndex===slot&&p.percent>before),{slot:1-role,before},{timeout:2500});await a.waitForTimeout(650);checks.push({role,at,connected:true});
  }
 }
 }catch(error){failure=String(error.stack||error);}
 await phase('settle');await pages[0].waitForTimeout(1000);const {traces,statuses,captureDiagnostics}=await require('./capture-workload.cjs').captureWorkload(pages,state,p=>p.evaluate(()=>window.mainCombat));
 for(let i=0;i<traces.length;i++){const end=statuses[i].sampledAt;for(const key of ['frames','predictedHits','effectPackets','playedEffects','commandRelays','displayedCorrections','keys','impactFrames','inputSamples','probeReplies','replayPulses','pacing','clockChanges','recoveries'])traces[i][key]=(traces[i][key]??[]).filter(x=>(x.time??x.sampledAt??x.keyAt??-Infinity)<=end);}
 captureDiagnostics.recoveriesAfter=await Promise.all(pages.map(p=>p.evaluate(()=>window.mainCombat.recoveries)));
 const {platformSummary}=require('./canonical-network-trial-analysis.cjs');const actor=statuses[0].id;
 const {analyzeHitlag,analyzeDisplayed}=require('./canonical-combat-analysis.cjs');
 const views=traces.map(d=>({textureUploads:d.textureUploads??[],readyMarks:d.readyMarks??[],recoveries:d.recoveries,timing:{pacing:d.pacing,clockChanges:d.clockChanges,inputEdges:d.inputSamples.filter(s=>s.pressed||s.released)},packetDelays:{outgoing:d.packetTransits.filter(t=>t.direction==='up').length,probesUp:d.packetTransits.filter(t=>t.direction==='up'&&t.event==='canonical:probe').length,acksDown:d.packetTransits.filter(t=>t.direction==='down-ack').length,acksTimedOut:d.packetTransits.filter(t=>t.direction==='down-ack'&&t.timedOutBeforeDelivery).length,ackRttMs:d.packetTransits.filter(t=>t.direction==='down-ack').map(t=>t.rttMs),probeReplies:d.probeReplies},replayPulses:d.replayPulses.map(pulse=>{const f=d.frames.find(f=>f.time>=pulse.keyAt&&f.time<=pulse.keyAt+500&&f.players.some(p=>p.id===pulse.playerId&&(Math.abs(p.x-pulse.baseX)>.01||p.facing!==pulse.baseFacing)));return {...pulse,responseMs:f?f.time-pulse.keyAt:null};}),platform:platformSummary(d,actor),predictedImpacts:{uniqueIds:[...new Set(d.impactFrames.flatMap(f=>f.cues.map(c=>c.id)))],visibleFrames:d.impactFrames.filter(f=>f.drawn.length>0).length,misalignedFrames:d.impactFrames.filter(f=>f.cues.some(c=>!f.drawn.some(s=>s.id===c.id&&s.x===c.x&&s.y===c.y))).length},hitlag:analyzeHitlag(d),visibleCorrections:d.displayedCorrections.flatMap(f=>f.actors).filter(a=>!a.local).map(a=>({distance:a.visibleCorrection,previousState:a.previousState,currentState:a.currentState})),corrections:analyzeDisplayed(d,0),confirmed:d.effectPackets.reduce((n,p)=>n+p.hits.length,0),played:d.playedEffects.length,contactAges:d.playedEffects.map(h=>h.presentation?.ageTicks),contactVisuals:d.playedEffects.filter(h=>h.presentation?.contactVisuals).length,actions:d.keys.filter(k=>k.code==='KeyZ').map(k=>{const f=d.frames.find(f=>f.time>=k.time&&f.time<=k.time+500&&f.players.some(p=>p.id===k.id&&p.state==='ATTACK'));return f?f.time-k.time:null;}),artMissing:d.frames.filter(f=>f.players.some(p=>!p.drawing?.bodyVisible)).length}));
 for(let i=0;i<traces.length;i++)require('fs').writeFileSync(require('path').join(out,'combat-seat'+i+'.json'),JSON.stringify(traces[i]));
 const coverage=views.every(v=>v.confirmed===12&&v.played===12)&&statuses.every(s=>s.status.resyncs===0)&&views.every(v=>v.artMissing===0)&&views.slice(0,2).every(v=>v.actions.length===6&&v.actions.every(Number.isFinite));
 return {passed:!failure&&coverage,failure:failure??(!coverage?'Contact/response/art/resync coverage failed':undefined),durationMs:Date.now()-start,captureDiagnostics,platformProbe,checks,views,statuses,inputSamples:traces.flatMap(d=>d.inputSamples)};
};
