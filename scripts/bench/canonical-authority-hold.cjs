/** Controlled application-dispatch fault: hold authority only, not inputs or probes. */
exports.run=async(page,phase)=>{
 await phase('authority-budget-hold');
 const before=await page.evaluate(()=>{const p=window.__smashDebug.client.canonicalPilot;return {waits:p.metrics.authorityBudgetWaits,hard:p.metrics.hardRecoveries,head:p.model.tick,confirmed:p.committed.tick};});
 await page.evaluate(()=>window.holdCanonicalAuthority(1400));
 await page.waitForFunction(before=>window.__smashDebug.client.canonicalPilot.metrics.authorityBudgetWaits>before,before.waits,{timeout:3000});
 const waiting=await page.evaluate(()=>{const p=window.__smashDebug.client.canonicalPilot;return {head:p.model.tick,confirmed:p.committed.tick,next:p.clock.nextTick};});
 await page.keyboard.press('KeyZ',{delay:45});
 await page.waitForFunction(()=>window.mainCombat.inputSamples.filter(s=>s.phase==='authority-budget-hold'&&(s.pressed&16||s.released&16)).length>=2,null,{timeout:4000});
 const after=await page.evaluate(()=>{const p=window.__smashDebug.client.canonicalPilot;return {waits:p.metrics.authorityBudgetWaits,hard:p.metrics.hardRecoveries,head:p.model.tick,confirmed:p.committed.tick,edges:window.mainCombat.inputSamples.filter(s=>s.phase==='authority-budget-hold'&&(s.pressed&16||s.released&16)).map(s=>({playerId:s.playerId,tick:s.tick,seq:s.seq,pressed:s.pressed,released:s.released}))};});
 if(waiting.head-waiting.confirmed>60||after.hard!==before.hard||after.edges.length!==2||!after.edges[0].pressed||!after.edges[1].released)throw Error('Authority-budget hold recovery failed');
 await page.waitForTimeout(700);
 return {name:'authority-budget-hold',kind:'authority-hold',heldMs:1400,before,waiting,after};
};
