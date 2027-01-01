const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
exports.run=async(pages,out,onPhase=()=>{})=>{
 const checks=[],failures=[],state=p=>p.evaluate(()=>window.combatState()),self=s=>s.players.find(p=>p.id===s.id);
 const phase=async name=>{onPhase(name);await Promise.all(pages.map(p=>p.evaluate(n=>window.combatPhase=n,name)));};
 for(const p of pages)await p.evaluate(()=>{
  const pilot=window.__smashDebug.client.canonicalPilot;window.chargeSamples=[];
  const actor=()=>{const a=pilot.model?.snapshot().players[window.combatState().id];return a&&{frame:a.stateFrame,move:a.currentMoveId,state:a.state,charge:a.chargeFrames,source:a.smashChargeSource,x:a.x};};
  const prepare=pilot.prepare.bind(pilot);pilot.prepare=(input,dispatch,prepared)=>{const before=window.chargeActive?actor():undefined;return prepare(input,dispatch,result=>{if(window.chargeActive&&result)window.chargeSamples.push({time:performance.now(),phase:window.combatPhase,tick:result.tick,seq:result.seq,input:result,before,entry:(()=>{const a=pilot.model.checkpointAt(result.tick-1)?.simulation.data.state.players[result.playerId];return a&&{charge:a.chargeFrames,source:a.smashChargeSource,frame:a.stateFrame,move:a.currentMoveId};})(),applied:(()=>{const a=pilot.model.checkpointAt(result.tick)?.simulation.data.state.players[result.playerId];return a&&{charge:a.chargeFrames,source:a.smashChargeSource,frame:a.stateFrame,move:a.currentMoveId,state:a.state,active:!!a.activeHitbox,hit:pilot.model.eventsAt(result.tick)?.hits.some(h=>h.attackerId===result.playerId)};})(),after:actor(),confirmed:pilot.model.confirmedTick});prepared?.(result);});};
 });
 const neutral=async(p,keepTrace=false)=>{await p.keyboard.up('KeyZ');await p.evaluate(keepTrace=>{if(window.chargePad)Object.assign(window.chargePad,{held:0,stickX:0,stickY:0,cStickX:0,cStickY:0,rightStickNeutral:true});window.__smashDebug.client.inputManager.setGamepadSource(null);if(!keepTrace)window.chargeActive=false;},keepTrace);};
 const auto=process.env.ETH_CHARGE_AUTO==='1',count=Number(process.env.ETH_CHARGE_LIMIT??(auto?8:16));
 try{
  outer:for(const seat of [0,pages.length-1])for(const facing of [1,-1])for(const owner of ['stick','face'])for(const first of (auto?['auto']:['face','stick'])){
   if(checks.length>=count)break outer;const p=pages[seat],name=`charge-s${seat}-${facing}-${owner}-${first}`;await phase(name);await neutral(p);
   await p.waitForFunction(()=>{const s=window.combatState(),a=s.players.find(p=>p.id===s.id);return a.isGrounded&&a.state==='IDLE';},null,{timeout:5000});
   await p.keyboard.press(facing>0?'ArrowRight':'ArrowLeft',{delay:35});await p.waitForTimeout(500);
   await p.evaluate(({owner,facing})=>{window.chargeActive=true;const a=window.chargePad={connected:true,held:owner==='stick'?16:2048,stickX:0,stickY:owner==='face'?-1:0,cStickX:owner==='stick'?facing:0,cStickY:0,faceAttackHeld:false,rightStickNeutral:owner!=='stick'};window.__smashDebug.client.inputManager.setGamepadSource({sampleInput:()=>({...a}),getHeldBits:()=>a.held});},{owner,facing});
   if(owner==='face')await p.keyboard.down('KeyZ');
   await p.waitForFunction(owner=>{const s=window.combatState(),a=s.players.find(p=>p.id===s.id);return a.smashChargeSource===owner&&a.chargeFrames>=24;},owner,{timeout:3000});
   if(owner==='stick')await p.keyboard.down('KeyZ');else await p.evaluate(facing=>Object.assign(window.chargePad,{held:16,stickY:0,cStickX:facing,rightStickNeutral:false}),facing);
   if(auto){
    await p.waitForFunction(owner=>{const s=window.combatState(),a=s.players.find(p=>p.id===s.id);return a.smashChargeSource===owner&&a.chargeFrames===60;},owner,{timeout:5000});
    await p.waitForFunction(()=>{const s=window.combatState();return s.players.find(p=>p.id===s.id).state==='IDLE';},null,{timeout:5000});await p.waitForTimeout(120);assert.equal(self(await state(p)).state,'IDLE','held full charge retriggered');const ownerId=(await state(p)).id;await Promise.all(pages.map(q=>q.waitForFunction(id=>window.combatState().players.find(a=>a.id===id).state==='IDLE',ownerId,{timeout:2000})));await p.waitForTimeout(100);
    await neutral(p,true);await p.waitForFunction(name=>window.chargeSamples.some(s=>s.phase===name&&!s.input.faceAttackHeld&&!s.input.rightStickHeld),name,{timeout:2000});await p.evaluate(()=>window.chargeActive=false);checks.push({name,kind:'auto',seat,facing,owner,first});continue;
   }
   await p.waitForFunction(owner=>{const s=window.combatState(),a=s.players.find(p=>p.id===s.id);return a.smashChargeSource===owner&&a.chargeFrames>=36;},owner,{timeout:2000});
   const before=self(await state(p)),firstAt=await p.evaluate(()=>performance.now());
   if(first==='face')await p.keyboard.up('KeyZ');else await p.evaluate(()=>Object.assign(window.chargePad,{held:0,cStickX:0,rightStickNeutral:true}));
   await p.waitForTimeout(100);const middle=self(await state(p));
   const proof=await p.evaluate(({name,first,firstAt})=>window.chargeSamples.find(s=>s.phase===name&&s.time>=firstAt&&!s.input[first==='face'?'faceAttackHeld':'rightStickHeld']),{name,first,firstAt});
   assert(proof?.entry&&proof?.applied,'release checkpoint missing');
   if(first===owner){assert.equal(proof.applied.source,'released');assert.equal(proof.applied.charge,proof.entry.charge);}else{assert.equal(proof.applied.source,owner);assert.equal(proof.applied.charge,Math.min(60,proof.entry.charge+1));}
   await neutral(p,true);await p.waitForFunction(name=>window.chargeSamples.some(s=>s.phase===name&&!s.input.faceAttackHeld&&!s.input.rightStickHeld),name,{timeout:2000});await p.waitForTimeout(150);await p.evaluate(()=>window.chargeActive=false);await p.waitForTimeout(750);checks.push({name,seat,facing,owner,first,before:before.chargeFrames,middle:middle.chargeFrames,firstAt});
  }
 }catch(e){failures.push({phase:await pages[0].evaluate(()=>window.combatPhase),error:String(e.stack||e)});}finally{for(const p of pages)await neutral(p);}
 await phase('settle');await pages[0].waitForTimeout(700);const statuses=await Promise.all(pages.map(state)),traces=[];
 for(let i=0;i<pages.length;i++){const d=await pages[i].evaluate(()=>({samples:window.chargeSamples,inputs:window.mainCombat.inputSamples,recoveries:window.mainCombat.recoveries,frames:window.mainCombat.frames.map(f=>({tick:f.tick,time:f.time,phase:f.phase,players:f.players.map(p=>({id:p.id,state:p.state,move:p.currentMoveId,frame:p.stateFrame,charge:p.chargeFrames,source:p.smashChargeSource,presentedTick:p.presentedTick,art:p.drawing?.bodyVisible}))}))}));fs.writeFileSync(path.join(out,'charge-seat'+i+'.json'),JSON.stringify(d));traces.push(d);}
 const semantics=require('./charge-release-analysis.cjs').analyze(traces.flatMap(d=>d.samples),checks);
 const observers=require('./charge-release-analysis.cjs').analyzeObservers(traces,checks,statuses,semantics);
 const passed=observers.passed&&semantics.passed&&!failures.length&&checks.length===count&&statuses.every(s=>!s.status.resyncs&&!s.status.hardRecoveries);
 return {passed,semantics,observers,failure:failures[0]?.error,checks,failures,expected:count,statuses,views:traces.map(d=>({replayPulses:[],recoveries:d.recoveries,chargeSamples:d.samples.length})),inputSamples:traces.flatMap(d=>d.inputs).filter(s=>s.phase?.startsWith('charge-'))};
};
