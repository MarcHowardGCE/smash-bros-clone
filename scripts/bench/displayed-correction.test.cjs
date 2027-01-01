const assert=require('node:assert/strict');
(async()=>{
 const {measureDisplayedCorrection:m}=await import('./displayed-correction.ts');
 const p={id:'a',slot:0,x:10,y:20,state:'IDLE'},c={...p,x:15};
 assert.equal(m(p,p,c).distance,0,'normal movement is not correction');
 const r=m(p,c,{...c,x:18,y:24});assert.equal(r.distance,5);assert.equal(r.motionX,3);assert.equal(r.motionY,4);assert.equal(r.displayedX,r.dx+r.motionX);assert.equal(r.displayedY,r.dy+r.motionY);
 assert.equal(m(p,undefined,c),undefined,'missing history cannot mean zero correction');
 const h=m(p,{...p,x:20},{...p,x:20}),v=m({...p,x:30},{...p,x:40},{...p,x:40});
 assert.equal(h.dx-v.dx,0,'common translation preserves pair spacing');
 const different=m({...p,x:30},{...p,x:45},{...p,x:45});assert.equal(Math.abs(h.dx-different.dx),5,'independent correction changes pair spacing');
 console.log('Displayed correction checks passed: same-tick error, motion decomposition, missing history, pair-relative shift.');
})().catch(e=>{console.error(e);process.exitCode=1});
