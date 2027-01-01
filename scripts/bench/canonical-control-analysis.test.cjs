const assert=require('node:assert/strict'),{verifyControlEdges:verify}=require('./canonical-control-analysis.cjs');
const samples=[{playerId:'a',tick:1,seq:1,phase:'outside-workload',held:16,faceAttackHeld:true,rightStickHeld:true},{playerId:'a',tick:2,seq:2,phase:'charge',held:16,pressed:0,released:0,faceAttackHeld:true,rightStickHeld:false},{playerId:'a',tick:3,seq:3,phase:'shield',held:64,pressed:64,released:16,faceAttackHeld:false,rightStickHeld:false}],checks=[{name:'charge'},{name:'shield'}],receipts=samples.map(s=>({owner:s.playerId,tick:s.tick,seq:s.seq,ok:true,result:'accepted'}));
assert.equal(verify(samples,receipts,checks).passed,true);assert.equal(verify(samples,receipts,checks).total,2);
assert.equal(verify(samples,receipts.filter(r=>r.tick!==2),checks).unaccepted[0].splitSourceEdge,true);
assert.equal(verify(samples,receipts,[...checks,{name:'absent'}]).passed,false);
assert.equal(verify(samples,[...receipts.map(r=>({...r,ok:false,result:'too-future'})),receipts[1],receipts[2]],checks).passed,true);
assert.equal(verify(samples,[...receipts.filter(r=>r.tick!==2),{...receipts[1],tick:4}],checks).passed,false);
assert.equal(verify([],[],[]).passed,false);console.log('Control edge acceptance checks passed');
