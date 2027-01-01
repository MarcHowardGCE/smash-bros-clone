const assert=require('node:assert/strict');
const {analyze}=require('./canonical-combat-analysis.cjs');
const p=(frame,hitlag)=>({id:'a',slot:0,state:'ATTACK',frame,hitlag,art:true,drawing:{frameRect:'one'}});
function fixture(){return {frames:[{time:0,tick:10,players:[p(3,2)]},{time:17,tick:11,players:[p(3,1)]}],corrections:[],pairs:[],effectPackets:[],wireEffects:[],predictedHits:[],playedEffects:[]};}
const hit={attackerId:'a',defenderId:'b',moveId:'JAB',damage:3,knockbackMagnitude:4,worldX:0,worldY:0};
{
 const d=fixture();d.effectPackets=[{tick:10,time:5,hits:[hit]},{tick:11,time:7,hits:[hit]}];d.wireEffects=[{tick:10,time:3},{tick:11,time:4}];d.playedEffects=[{...hit,time:10},{...hit,time:12}];
 const s=analyze(d,0,0);assert.equal(s.uniquePacketHits,2);assert.equal(s.unmatchedCallbacks,0);assert.deepEqual(s.effects.map(e=>e.tick),[10,11]);assert.equal(s.freezeChecks,1);assert.equal(s.freezeViolations,0);
 d.playedEffects.push({...hit,time:13});assert.equal(analyze(d,0,0).unmatchedCallbacks,1);
}
{
 const d=fixture();d.frames[1].players[0].frame=4;assert.equal(analyze(d,0,0).freezeViolations,1);
}
{
 const d=fixture(),h={...hit,moveId:'FORWARD_THROW'};d.effectPackets=[{tick:10,time:5,hits:[h]}];d.playedEffects=[{...h,time:11,ownerShown:{currentMoveId:null},shown:{state:'IDLE',stateFrame:8},beforeArt:{clip:'idle'}}];
 const s=analyze(d,0,0);assert.equal(s.pairedCallbacksAfterMove,1);assert.equal(s.effects[0].victimState,'IDLE');assert.equal(s.effects[0].deliveryToPlayMs,6);
}
console.log('Combat analysis checks passed: tick identity, duplicate callbacks, freeze violations and late paired cues.');

{
 const {analyzeDisplayed}=require('./canonical-combat-analysis.cjs');
 const d={historyUnavailable:2,displayedCorrections:[{time:10,actors:[{dx:3,dy:4,distance:5,motionX:2,motionY:0,displayedX:5,displayedY:4,currentState:'GRAB_HOLDING'}],pairs:[{relativeCorrection:2}]}]};
 const s=analyzeDisplayed(d,0);assert.equal(s.contactStateMax,5);assert.equal(s.heldPairRelativeMax,2);assert.equal(s.historyUnavailable,2);assert.equal(s.decompositionErrors,0);
 assert.equal(analyzeDisplayed(d,11).frames,0);
 d.displayedCorrections[0].actors[0].displayedX=99;assert.equal(analyzeDisplayed(d,0).decompositionErrors,1);
}
