const {test}=require('node:test'),assert=require('node:assert/strict'),{verify}=require('./response-transport-analysis.cjs');
const fixture=()=>({views:[{arrival:{packets:[{lane:'up',requestedMs:0,serverOwned:true}]}}],serverUplinkTrace:[{queuedWallMs:100,readyWallMs:221,deliveredWallMs:240,requestedMs:120,timerLatenessMs:1,fifoWaitMs:19}]});
test('accounts for separate timer lateness and FIFO wait',()=>assert(verify(fixture(),true).passed));
test('rejects double upstream injection',()=>{const r=fixture();r.views[0].arrival.packets[0].requestedMs=20;assert(!verify(r,true).passed);});
test('requires actual server records and finite residence accounting',()=>{const r=fixture();r.serverUplinkTrace[0].fifoWaitMs=0;assert(!verify(r,true).passed);r.serverUplinkTrace=[];assert(!verify(r,true).passed);});
test('does not relabel server injection as browser-owned',()=>{assert(!verify(fixture(),false).passed);const r=fixture();r.serverUplinkTrace=[];assert(verify(r,false).passed);});

test('retains signed timer rounding without inventing unaccounted residence',()=>{const r=fixture();Object.assign(r.serverUplinkTrace[0],{readyWallMs:219.1,deliveredWallMs:238.1,timerLatenessMs:-.9});assert(verify(r,true).passed);});
