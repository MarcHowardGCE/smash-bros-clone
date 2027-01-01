const assert=require('node:assert/strict'),{captureWorkload}=require('./capture-workload.cjs');
(async()=>{let exported=false;const calls=[];
 const result=await captureWorkload([0,1],async id=>{calls.push('status'+id);return {status:{resyncs:exported?1:0}};},async id=>{calls.push('trace'+id);exported=true;return {frames:[]};});
 assert.deepEqual(result.statuses.map(s=>s.status.resyncs),[0,0]);assert.deepEqual(result.captureDiagnostics.after.map(s=>s.status.resyncs),[1,1]);assert.deepEqual(calls,['status0','status1','trace0','trace1','status0','status1']);
 const existing=await captureWorkload([0],async()=>({status:{resyncs:2}}),async()=>({}));assert.equal(existing.statuses[0].status.resyncs,2);
 console.log('Workload boundary checks passed: export stalls cannot contaminate earlier status, and real workload resyncs remain visible.');
})().catch(e=>{console.error(e);process.exitCode=1;});
