/** Capture small workload status BEFORE intrusive trace export. Export recovery is separate. */
exports.captureWorkload=async(pages,status,trace)=>{
 const statuses=await Promise.all(pages.map(status));
 const start=Date.now(),traces=await Promise.all(pages.map(trace));
 const after=await Promise.all(pages.map(status));
 return {statuses,traces,captureDiagnostics:{exportMs:Date.now()-start,after}};
};
