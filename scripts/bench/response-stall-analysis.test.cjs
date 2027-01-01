
const assert=require('assert/strict'),{analyzeAction}=require('./response-stall-analysis.cjs');
const a={time:100,action:'Shield',facing:-1,responseMs:30,renderMs:1,timing:[{kind:'pacing',time:105,ok:false},{kind:'poll',time:120,pressed:64},{kind:'pacing',time:125,ok:false},{kind:'prepare',begin:120,time:128,cost:8}]};
const s=analyzeAction(a);assert.equal(s.firstPollMs,20);assert.equal(s.pollToRenderMs,10);assert.equal(s.blockedBeforePoll,1);assert.equal(s.prepareMaxMs,8);
const b=analyzeAction({...a,action:'Attack'});assert.equal(b.firstPollMs,null);assert.equal(b.blockedBeforePoll,2);
console.log('Response stall phase analysis checks passed');

const windowed=analyzeAction({time:100,action:'Jump',facing:1,responseMs:10,timing:[{kind:'render-tick',begin:35,time:45,waitingBefore:true,nextBefore:1,serverAtBegin:1},{kind:'pacing',time:61,ok:true},{kind:'poll',time:62,pressed:4},{kind:'render-tick',begin:60,time:65,waitingBefore:true,nextBefore:1,serverAtBegin:1}]});
assert.equal(windowed.eligibleResumeFrames.length,1);assert.equal(windowed.eligibleResumeFrames[0].polls,1);
