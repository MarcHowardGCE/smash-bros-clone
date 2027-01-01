import {test} from 'node:test';import assert from 'node:assert/strict';
import {observeHitlagProbe as observe,beginHitlagBoundary as begin} from './canonical-hitlag-probe.mjs';
const arm=()=>({phase:'jab',stage:0,edges:[]});
const sample=(seq,pressed=0,released=0,hitlag=8)=>({phase:'jab',tick:100+seq,seq,sampledHead:100+seq,sampledHitlag:hitlag,pressed,released});
test('starts after a prepared frozen sample and waits for each actual edge before dispatching the next',()=>{
 const a=arm();assert.equal(observe(a,sample(0)).type,'keydown');
 assert.equal(observe(a,sample(1)),undefined);assert.equal(a.stage,1);
 assert.equal(observe(a,sample(2,64)).type,'keyup');
 assert.equal(observe(a,sample(3,0,64)).type,'keydown');
 assert.equal(observe(a,sample(4,64)),undefined);assert.equal(a.done,true);assert.equal(a.edges.length,3);
});
test('does not start from a pacing check or thawed sample',()=>{const a=arm();observe(a,sample(0,0,0,0));assert.equal(a.stage,0);assert.equal(a.frozenSamples,undefined);});
test('does not consume the command that caused its own dispatch',()=>{const a=arm();observe(a,sample(5));assert.equal(observe(a,sample(5,64)),undefined);assert.equal(a.stage,1);});
test('retains thawed observations as failures for the analyzer rather than hiding them',()=>{const a=arm();observe(a,sample(0));observe(a,sample(1,64,0,0));observe(a,sample(2,0,64,0));observe(a,sample(3,64,0,0));assert.equal(a.done,true);assert.equal(a.observations.at(-1).hitlag,0);});
test('ignores a different phase and finished probes',()=>{const a=arm();observe(a,{...sample(0),phase:'other'});assert.equal(a.stage,0);a.done=true;observe(a,sample(1));assert.equal(a.edges.length,0);});


test('targets the next eligible entry-three slot across an unissued neutral-slot jump',()=>{const a={...arm(),startAt:3},slot={phase:'jab',allowed:true,head:100,nextTick:102,nextSeq:102,hitlag:4};const edge=begin(a,slot);assert.equal(edge.type,'keydown');assert.equal(edge.forecastEntry,3);assert.equal(edge.afterSeq,101);assert.equal(slot.nextTick,102);});
test('does not start early without pacing permission or after a skipped entry-three slot',()=>{for(const allowed of [false,true]){const a={...arm(),startAt:3};assert.equal(begin(a,{phase:'jab',allowed,head:100,nextTick:101,nextSeq:101,hitlag:5}),undefined);assert.equal(a.stage,0);}const a={...arm(),startAt:3};begin(a,{phase:'jab',allowed:true,head:100,nextTick:103,nextSeq:103,hitlag:4});assert.equal(a.missedStart,true);assert.equal(a.done,true);assert.equal(a.edges.length,0);});


test('queues a terminal start from prepared post-three before the next pacing catch-up',()=>{
 const a={...arm(),startAt:3};assert.equal(observe(a,sample(0,0,0,4)),undefined);
 const s=sample(1,0,0,3),copy=structuredClone(s),edge=observe(a,s);
 assert.equal(edge.type,'keydown');assert.equal(edge.afterSeq,1);assert.equal(a.stage,1);assert.deepEqual(s,copy);
 // Subsequent polling cannot mark this already-started arm as an uncovered start.
 assert.equal(begin(a,{phase:'jab',allowed:true,head:101,nextTick:103,nextSeq:3,hitlag:3}),undefined);assert.equal(a.missedStart,undefined);
 assert.equal(observe(a,sample(2,64,0,2)).type,'keyup');
 assert.equal(observe(a,sample(3,0,64,1)).type,'keydown');
 observe(a,sample(4,64,0,0));assert.equal(a.done,true);assert.equal(a.edges.length,3);
});
test('does not synthesize a prepared opportunity from a stale model head or thawed tick',()=>{
 for(const s of [{...sample(1,0,0,3),sampledHead:105},sample(1,0,0,2),sample(1,0,0,0)]){
 const a={...arm(),startAt:3};assert.equal(observe(a,s),undefined);assert.equal(a.stage,0);assert.equal(a.edges.length,0);
 }
});
test('preserves a late third edge as failed evidence after prepared-terminal initiation',()=>{
 const a={...arm(),startAt:3};observe(a,sample(0,0,0,3));observe(a,sample(1,64,0,2));observe(a,sample(2,0,64,1));observe(a,sample(4,64,0,0));
 assert.equal(a.done,true);assert.equal(a.observations.at(-1).tick,104);assert.equal(a.observations.at(-1).hitlag,0);
});
