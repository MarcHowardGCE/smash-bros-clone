const assert=require('node:assert/strict');
const {analyzeHitlag}=require('./canonical-combat-analysis.cjs');
const hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:2,worldX:10,worldY:20};
const fixture=(initial,remaining,shown,age=0)=>({effectPackets:[{tick:10,hits:[hit]}],predictedHits:[{...hit,tick:10,ordinal:0,time:100,seenAtHead:10+age,contactHitlag:[initial,initial],discoveryHitlag:[remaining,remaining]}],frames:[{time:101,tick:10+age,players:[{id:'b',hitlag:shown?remaining:0}]}]});
assert.equal(analyzeHitlag(fixture(5,4,true)).counts['available-shown'],1);
assert.equal(analyzeHitlag(fixture(5,4,false)).counts['available-missed'],1);
assert.equal(analyzeHitlag(fixture(5,0,false,14)).counts['expired-before-discovery'],1);
assert.equal(analyzeHitlag(fixture(0,0,false)).counts['no-hitlag'],1);
const missing=fixture(5,4,true);missing.predictedHits=[];assert.equal(analyzeHitlag(missing).counts.unobserved,1);
const unknown=fixture(null,null,false);assert.equal(analyzeHitlag(unknown).counts.unmeasured,1);
const unrelated=fixture(5,4,false);unrelated.frames[0].players.push({id:'c',hitlag:4});assert.equal(analyzeHitlag(unrelated).counts['available-missed'],1);

const recovered=fixture(5,0,false,14);recovered.frames.push({time:120,tick:25,players:[{id:'b',hitlag:4,presentedTick:11}]});assert.equal(analyzeHitlag(recovered).counts['recovery-shown'],1);
recovered.frames[1].players[0].presentedTick=30;assert.equal(analyzeHitlag(recovered).counts['expired-before-discovery'],1);
recovered.frames[1].players[0].presentedTick=11;recovered.frames[1].players[0].id='unrelated';assert.equal(analyzeHitlag(recovered).counts['expired-before-discovery'],1);

const shifted=fixture(0,0,false);shifted.predictedHits[0].worldX+=25;const geometry=analyzeHitlag(shifted).contacts[0];assert.equal(geometry.classification,'no-hitlag');assert.equal(geometry.geometryChanged,true);assert.equal(geometry.geometryDelta.x,-25);
const changedDamage=fixture(5,4,true);changedDamage.predictedHits[0].damage++;assert.equal(analyzeHitlag(changedDamage).contacts[0].classification,'revised-payload-unmeasured');
const ordinal=fixture(5,4,true);ordinal.predictedHits[0].ordinal=1;assert.equal(analyzeHitlag(ordinal).counts.unobserved,1);
const epoch=fixture(5,4,true);epoch.effectPackets[0].epoch='new';epoch.predictedHits[0].epoch='old';assert.equal(analyzeHitlag(epoch).counts.unobserved,1);
const actor=fixture(5,4,true);actor.predictedHits[0].attackerId='other';assert.equal(analyzeHitlag(actor).counts.unobserved,1);
const empty=fixture(5,4,true);empty.predictedHits[0].contactHitlag=[];assert.equal(analyzeHitlag(empty).counts.unmeasured,1);
const corrected=fixture(5,4,true);corrected.predictedHits[0].damage++;corrected.predictedHits.push({...corrected.predictedHits[0],damage:hit.damage});assert.equal(analyzeHitlag(corrected).counts['available-shown'],1);
console.log('17 hitlag evidence checks passed; event identity, gameplay revisions and geometry corrections remain distinct.');

const {analyzeRetention}=require('./canonical-combat-analysis.cjs');
const retained=fixture(5,4,true);retained.effectPackets[0].epoch='one';retained.contactRetention=[
 {epoch:'one',tick:10,ordinal:0,attackerId:'a',defenderId:'b',moveId:'JAB',time:90,phase:'authority:before',checkpoint:true,output:true,event:true,contactHitlag:[5,5]},
 {epoch:'one',tick:10,ordinal:0,attackerId:'a',defenderId:'b',moveId:'JAB',time:100,phase:'authority:after',checkpoint:false,output:false,event:false}
];
assert.equal(analyzeRetention(retained).captured,1);assert.equal(analyzeRetention(retained).pruned,1);assert.equal(analyzeRetention(retained).outputRemoved,1);assert.equal(analyzeRetention(retained).missing,0);
retained.contactRetention[0].epoch='other';assert.equal(analyzeRetention(retained).missing,1);
console.log('Retention analysis checks passed: captured history, subsequent eviction and foreign epochs remain distinct.');
