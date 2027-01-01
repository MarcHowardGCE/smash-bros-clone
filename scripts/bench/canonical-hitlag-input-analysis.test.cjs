const {test}=require('node:test'),assert=require('node:assert/strict'),{analyze}=require('./canonical-hitlag-input-analysis.cjs');
const fixture=()=>{const inputSamples=[0,1,2].map((n)=>({playerId:'p',phase:'x',sampledHead:11+n,sampledHitlag:7-n,tick:11+n,seq:11+n,pressed:n===1?0:64,released:n===1?64:0}));return {hitlagArms:[{id:'a',phase:'x',stage:3,edges:[0,1,2].map(n=>({head:10+n,type:n===1?'keyup':'keydown'}))}],inputSamples};};
test('requires sampled and accepted press-release-press while frozen',()=>{const d=fixture();assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).completed,1);});
test('rejects an unsampled release even when all DOM events fired',()=>{const d=fixture();d.inputSamples.splice(1,1);assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).failed,1);});
test('rejects an unaccepted edge and a thawed input',()=>{for(const mode of ['accept','thaw']){const d=fixture();if(mode==='thaw')d.inputSamples[1].sampledHitlag=0;const edges=d.inputSamples.map((e,n)=>({...e,accepted:mode!=='accept'||n!==1}));assert.equal(analyze(d,'p',edges).failed,1);}});
test('records unavailable hitlag as uncovered rather than sampled',()=>{const d=fixture();d.hitlagArms[0]={id:'a',phase:'x',stage:0,edges:[]};const r=analyze(d,'p',[]);assert.equal(r.completed,0);assert.equal(r.unavailable,1);});

test('accepts delayed preparation only when all ordered samples remain frozen and accepted',()=>{const d=fixture();for(const s of d.inputSamples){s.sampledHead+=3;s.tick+=3;}assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).completed,1);d.inputSamples[2].sampledHitlag=0;assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).failed,1);});

test('does not match a pre-dispatch command to a generated edge',()=>{const d=fixture();d.hitlagArms[0].edges[0].afterSeq=d.inputSamples[0].seq;assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).completed,0);});

test('accepts a terminal frozen command with entry hitlag one and post-tick zero',()=>{const d=fixture();for(const s of d.inputSamples){s.sampleBoundary='command-entry';s.sampledEntryHitlag=1;s.sampledHitlag=0;}assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).completed,1);});
test('rejects thawed or missing command-entry evidence even if a post-tick counter is positive',()=>{for(const entry of [0,undefined]){const d=fixture();for(const s of d.inputSamples){s.sampleBoundary='command-entry';s.sampledEntryHitlag=entry;}assert.equal(analyze(d,'p',d.inputSamples.map(e=>({...e,accepted:true}))).completed,0);}});

test('counts explicit heavy-probe checks without relaxing frozen-edge acceptance',()=>{
 const {verify}=require('./canonical-hitlag-input-analysis.cjs'),d=fixture();
 const combat={checks:[{name:'heavy0',hitlagProbe:true}],views:[{hitlagArms:d.hitlagArms}],statuses:[{id:'p'}],inputSamples:d.inputSamples};
 const edges=d.inputSamples.map(e=>({...e,accepted:true}));
 const r=verify(combat,edges,true);assert.equal(r.expectedArms,2);assert.equal(r.completed,1);
 d.inputSamples[1].sampledHitlag=0;assert.equal(verify(combat,edges,true).passed,false);
});
