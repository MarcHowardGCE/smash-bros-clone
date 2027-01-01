const {test}=require('node:test'),assert=require('node:assert/strict'),{analyze}=require('./charge-release-analysis.cjs');
const fixture=(owner,first)=>{const field=s=>s==='face'?'faceAttackHeld':'rightStickHeld',base={faceAttackHeld:true,rightStickHeld:true,pressed:0},state=(charge,source=owner)=>({move:'FORWARD_SMASH',charge,source});let charge=31;const rows=[{phase:'x',tick:1,seq:1,input:{...base},entry:state(30),applied:state(charge)}];
 const input={...base,[field(first)]:false};const source=first===owner?'released':owner;rows.push({phase:'x',tick:2,seq:2,input,entry:state(charge),applied:state(first===owner?charge:++charge,source)});
 rows.push({phase:'x',tick:3,seq:3,input:{faceAttackHeld:false,rightStickHeld:false,pressed:0},entry:state(charge,source),applied:state(charge,'released')});return {rows,checks:[{name:'x',owner,first}]};};
for(const owner of ['face','stick'])for(const first of ['face','stick'])test('accepts exact '+owner+' ownership with '+first+' released first',()=>{const f=fixture(owner,first);assert.equal(analyze(f.rows,f.checks).passed,true);});
test('rejects continued charging after the owner release',()=>{const f=fixture('stick','stick');f.rows[1].applied.charge++;assert.equal(analyze(f.rows,f.checks).passed,false);});
test('rejects early stop from the other source release',()=>{const f=fixture('face','stick');f.rows[1].applied.source='released';assert.equal(analyze(f.rows,f.checks).passed,false);});
test('requires both recorded source releases',()=>{const f=fixture('face','stick');f.rows.pop();assert.equal(analyze(f.rows,f.checks).passed,false);});
test('rejects a stalled charge while its owner remains held',()=>{const f=fixture('face','stick');f.rows[0].applied.charge=30;assert.equal(analyze(f.rows,f.checks).passed,false);});

const autoFixture=()=>({checks:[{name:'full',kind:'auto',owner:'stick'}],rows:[
 {phase:'full',tick:1,input:{rightStickHeld:true,faceAttackHeld:true,pressed:0},entry:{move:'FORWARD_SMASH',charge:59,source:'stick'},applied:{move:'FORWARD_SMASH',charge:60,source:'stick',state:'ATTACK'}},
 {phase:'full',tick:2,input:{rightStickHeld:true,faceAttackHeld:true,pressed:0},entry:{move:'FORWARD_SMASH',charge:60,source:'stick'},applied:{move:'FORWARD_SMASH',charge:60,source:'stick',state:'ATTACK',active:true}},
 {phase:'full',tick:3,input:{rightStickHeld:true,faceAttackHeld:true,pressed:0},entry:{move:null,charge:0},applied:{move:null,charge:0,state:'IDLE'}}]});
test('requires a real capped attack and return to idle while held',()=>{const f=autoFixture();assert.equal(analyze(f.rows,f.checks).passed,true);});
test('fails a full charge with no attack execution',()=>{const f=autoFixture();f.rows[1].applied.active=false;assert.equal(analyze(f.rows,f.checks).passed,false);});
test('fails charge beyond the cap or absent held-idle completion',()=>{for(const mode of ['cap','idle']){const f=autoFixture();if(mode==='cap')f.rows[1].applied.charge=61;else f.rows.pop();assert.equal(analyze(f.rows,f.checks).passed,false);}});

const observerFixture=()=>({traces:[{samples:[{phase:'x',tick:1,input:{rightStickHeld:true},applied:{source:'stick',move:'FORWARD_SMASH'}}],frames:[]},{samples:[],frames:[{phase:'x',tick:5,players:[{id:'a',source:'stick',charge:3,frame:4,state:'ATTACK'}]},{phase:'x',tick:13,players:[{id:'a',source:'released',charge:8,frame:10,state:'ATTACK'}]}]}],checks:[{name:'x',seat:0,owner:'stick'}],statuses:[{id:'a'},{id:'b'}],semantics:{trials:[{name:'x',releases:[{source:'stick',tick:12}]}]}});
const observe=f=>require('./charge-release-analysis.cjs').analyzeObservers(f.traces,f.checks,f.statuses,f.semantics);
test('observes charging and its end on the actual owner timeline',()=>{assert.equal(observe(observerFixture()).passed,true);});
test('fails a premature remote charge release',()=>{const f=observerFixture();f.traces[1].frames[1].tick=11;assert.equal(observe(f).passed,false);});
test('fails an unobserved charge or missing end',()=>{for(const missing of ['start','end']){const f=observerFixture();if(missing==='start')f.traces[1].frames.shift();else f.traces[1].frames.pop();assert.equal(observe(f).passed,false);}});
