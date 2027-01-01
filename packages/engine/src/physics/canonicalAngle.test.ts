import{it,expect}from'vitest';
import{canonicalLaunchAngle}from'./canonicalAngle.js';
it('canonicalizes the actual Node/Chrome 30-degree hit discrepancy',()=>{
 expect(canonicalLaunchAngle(0.5235987755982991)).toBe(0.523598775598);
 expect(canonicalLaunchAngle(0.5235987755982983)).toBe(0.523598775598);
});
it.each([-100,-Math.PI,-0,0,Math.PI/6,Math.PI/2,Math.PI,Math.PI*2,100])('normalizes stored angle %s with a bounded circular error',value=>{
 const angle=canonicalLaunchAngle(value);expect(angle).toBeGreaterThanOrEqual(0);expect(angle).toBeLessThan(2*Math.PI);expect(Object.is(angle,-0)).toBe(false);
 const normalized=((value%(2*Math.PI))+2*Math.PI)%(2*Math.PI);expect(Math.min(Math.abs(angle-normalized),Math.abs(angle-normalized+2*Math.PI),Math.abs(angle-normalized-2*Math.PI))).toBeLessThan(5.01e-13);
});
