const assert=require('node:assert/strict'),{summarizeReceipts,platformSummary}=require('./canonical-network-trial-analysis.cjs');
const sample={playerId:'a',tick:5,seq:7,phase:'attack'},reject={owner:'a',tick:5,seq:7,pressed:16,released:0,ok:false,result:'too-future',receivedDuring:'barrier'};
let r=summarizeReceipts([reject],[sample]);assert.equal(r.phases.attack.unrecoveredButtonEdges.length,1);assert.equal(r.phases['outside-workload'].rejected,0);
r=summarizeReceipts([reject,{...reject,ok:true,result:'accepted'}],[sample]);assert.equal(r.phases.attack.unrecoveredButtonEdges.length,0);assert.equal(r.phases.attack.rejectedButtonEdges.length,1);
r=summarizeReceipts([{...reject,pressed:0,released:16,result:'too-old'}],[sample]);assert.equal(r.phases.attack.unrecoveredButtonEdges.length,1);
r=summarizeReceipts([reject],[]);assert.equal(r.phases['outside-workload'].rejected,1);
const actor={id:'b',local:false,visibleCorrectionY:150,visibleCorrectionX:4},d={frames:[{phase:'platform',players:[{id:'b',y:322}]},{phase:'platform',players:[{id:'b',y:472}]}],displayedCorrections:[{phase:'movement',actors:[{...actor,visibleCorrectionY:999}]},{phase:'platform',actors:[actor,{...actor,id:'c',visibleCorrectionY:999}]}]};
const p=platformSummary(d,'b');assert.equal(p.maxVerticalStep,150);assert.equal(p.maxHorizontalStep,4);assert.equal(p.endY,472);assert.equal(p.verticalStepsOver16,1);


const replaySample={...sample,phase:'replay',pressed:16,released:0};const replay=summarizeReceipts([{...reject,hadAck:false,ok:true,result:'accepted'}],[replaySample]);
assert.equal(replay.replayEdges[0].accepted,true);assert.equal(replay.unacknowledgedMessagesObserved,1);
assert.equal(summarizeReceipts([],[replaySample]).replayEdges[0].accepted,false);

console.log('Phase, axis and replay receipt checks passed, including unacknowledged server observation.');
