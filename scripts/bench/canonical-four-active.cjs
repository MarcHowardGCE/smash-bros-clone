/** Four native keyboard participants: two separated pairs hold/pummel/throw concurrently. */
exports.run=async(pages,{phase,move,state,self})=>{
 if(pages.length!==4)throw Error('Four active participants required');
 const owners=[pages[0],pages[2]],victims=[pages[1],pages[3]],checks=[];
 const position=async()=>{await Promise.all(pages.map((p,i)=>move(p,[430,455,825,850][i])));await Promise.all(owners.map(p=>p.keyboard.press('ArrowRight',{delay:20})));await pages[0].waitForTimeout(250);};
 await phase('all-four-position');await position();
 await phase('all-four-jab');let before=await Promise.all(victims.map(async p=>self(await state(p)).percent));
 await Promise.all(owners.map(p=>p.keyboard.press('KeyZ',{delay:45})));
 await Promise.all(victims.map((p,i)=>p.waitForFunction(before=>{const s=window.combatState();return s.players.find(p=>p.id===s.id).percent>before;},before[i],{timeout:3500})));
 checks.push({name:'all-four-jab',kind:'simultaneous-jab',participants:4});await pages[0].waitForTimeout(700);
 await phase('all-four-grab');await position();await Promise.all(victims.map(p=>p.keyboard.down('ShiftLeft')));await pages[0].waitForTimeout(250);
 try{await Promise.all(owners.map(p=>p.keyboard.press('KeyC',{delay:45})));await Promise.all(owners.map(p=>p.waitForFunction(()=>{const s=window.combatState();return s.players.find(p=>p.id===s.id).isGrabbing;},null,{timeout:3000})));}finally{await Promise.all(victims.map(p=>p.keyboard.up('ShiftLeft')));}
 await Promise.all(pages.map(p=>p.waitForFunction(()=>window.mainCombat.frames.some(f=>f.phase==='all-four-grab'&&f.players.filter(p=>p.isGrabbing&&p.grabbedPlayerId).length===2),null,{timeout:3500})));
 const overlappingPairFrames=await Promise.all(pages.map(p=>p.evaluate(()=>window.mainCombat.frames.filter(f=>f.phase==='all-four-grab'&&f.players.filter(p=>p.isGrabbing&&p.grabbedPlayerId).length===2).length)));
 checks.push({name:'all-four-grab',kind:'simultaneous-grab',participants:4,overlappingPairFrames});
 await phase('all-four-pummel');before=await Promise.all(victims.map(async p=>self(await state(p)).percent));await Promise.all(owners.map(p=>p.keyboard.press('KeyZ',{delay:40})));
 await Promise.all(victims.map((p,i)=>p.waitForFunction(before=>{const s=window.combatState();return s.players.find(p=>p.id===s.id).percent>before;},before[i],{timeout:2500})));await pages[0].waitForTimeout(350);
 checks.push({name:'all-four-pummel',kind:'simultaneous-pummel',participants:4});
 await phase('all-four-throw');const since=await Promise.all(owners.map(p=>p.evaluate(()=>performance.now())));await Promise.all(owners.map(p=>p.keyboard.press('ArrowRight',{delay:50})));
 await Promise.all(owners.map((p,i)=>p.waitForFunction(since=>window.mainCombat.playedEffects.some(e=>e.time>=since&&e.moveId==='FORWARD_THROW'&&e.attackerId===window.combatState().id),since[i],{timeout:3500})));
 checks.push({name:'all-four-throw',kind:'simultaneous-throw',participants:4});await pages[0].waitForTimeout(800);
 return {checks,contacts:6,overlappingPairFrames};
};
