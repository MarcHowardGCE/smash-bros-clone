const assert=require('node:assert/strict'),{analyze}=require('./canonical-control-presentation.cjs');
const check={name:'shield-release-1-1',role:1};
const frame=(skip,state='IDLE',x=120)=>({phase:check.name,recovery:{guardSafetySkips:skip},players:[{slot:0,x:100,y:0,state:'IDLE'},{slot:1,x,y:0,state}]});
assert.equal(analyze({frames:[frame(0,'SHIELD')]},[check],0).allStatesVisible,true);
const safety=analyze({frames:[frame(0),frame(1)]},[check],0);assert.equal(safety.allStatesVisible,false);assert.equal(safety.policyPassed,true);assert.equal(safety.fallbacks.length,1);
assert.equal(analyze({frames:[frame(0),frame(0)]},[check],0).policyPassed,false);
assert.equal(analyze({frames:[frame(0,'IDLE',500),frame(1,'IDLE',500)]},[check],0).policyPassed,false);
assert.equal(analyze({frames:[frame(0),frame(1)]},[{...check,name:'ledge-1-left-LEDGE_ROLL',expected:'LEDGE_ROLL'}],0).policyPassed,false);
console.log('Control visibility and explicit safety-fallback checks passed');

const distant=(count,id='guard')=>({phase:check.name,recovery:{guardSafetySkips:count},defense:{guardSafetySkips:count,lastSkip:{id,reason:'proximity',peer:'third',distance:20}},players:[{id:'local',slot:0,x:100,y:0,state:'IDLE'},{id:'guard',slot:1,x:500,y:0,state:'IDLE'},{id:'third',slot:2,x:520,y:0,state:'IDLE'}]});
assert.equal(analyze({frames:[distant(0),distant(1)]},[check],0).policyPassed,true);
const unrelated=[distant(0),distant(1,'third')];for(const f of unrelated)f.players[2].x=120;assert.equal(analyze({frames:unrelated},[check],0).policyPassed,false);
