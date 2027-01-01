// Benchmark setup only. Use the engine's world geometry, including grab scaling.
exports.grabStationTargets=(move,owner,worldPosition)=>{
 const hit=move?.isGrab&&move.hitboxPerActiveFrame?.[0];
 if(!hit||!Number.isFinite(hit.offsetX)||hit.offsetX<=0||hit.offsetX>150||!Number.isFinite(owner?.x)||![-1,1].includes(owner?.facing))throw Error('Expected a bounded forward grab setup');
 const center=worldPosition({...owner,currentMoveId:move.id},hit),spacing=Math.abs(center.x-owner.x);
 if(!Number.isFinite(center.x)||!Number.isFinite(spacing)||spacing===0||spacing>150)throw Error('Invalid grab world geometry');
 return {attackerX:owner.x,victimX:center.x,spacing};
};
