import {MoveId} from '@smash/shared';
import {it,expect} from 'vitest';
import {PredictedImpacts} from './PredictedImpacts.js';
const hit={attackerId:'a',defenderId:'b',moveId:MoveId.JAB,damage:3,knockbackMagnitude:20,worldX:10,worldY:20};
it('ages sparks by model tick, corrects coordinates and removes a false prediction',()=>{
 const p=new PredictedImpacts('one');const sample=(x:number)=>()=>({hits:[{...hit,worldX:x}]});
 const first=p.project(5,4,sample(10));expect(first).toHaveLength(1);expect(first[0]).toMatchObject({x:10,age:0});
 const corrected=p.project(6,4,t=>t===5?{hits:[{...hit,worldX:12}]}:undefined);expect(corrected[0]).toMatchObject({id:first[0]!.id,x:12,age:1});
 expect(p.project(6,4,()=>undefined)).toEqual([]);
});
it('deduplicates late confirmation without restarting an expired spark',()=>{
 const p=new PredictedImpacts('one');p.project(5,4,()=>({hits:[hit]}));expect(p.handled(5,0,hit)).toBe(true);
 p.confirm(5,[hit]);expect(p.project(6,6,()=>undefined)[0]).toMatchObject({age:1});
 expect(p.project(15,15,()=>undefined)).toEqual([]);expect(p.handled(5,0,hit)).toBe(true);
});
it('keeps simultaneous ordinals distinct, detaches confirmation and clears on a new epoch instance',()=>{
 const p=new PredictedImpacts('one'),hits=[{...hit},{...hit}];p.confirm(8,hits);hits[0]!.worldX=999;
 const cues=p.project(8,8,()=>undefined);expect(cues).toHaveLength(2);expect(cues[0]!.x).toBe(10);expect(cues[0]!.id).not.toBe(cues[1]!.id);
 expect(new PredictedImpacts('two').handled(8,0,hit)).toBe(false);
});
it('does not retain an unconfirmed guess across the authoritative boundary and bounds old tombstones',()=>{
 const p=new PredictedImpacts('one');p.project(5,4,()=>({hits:[hit]}));expect(p.project(6,6,()=>undefined)).toEqual([]);
 p.project(300,300,()=>undefined);expect(p.handled(5,0,hit)).toBe(false);
});

it('can suppress a newly discovered expired contact while letting an existing cue finish without restarting',()=>{
 const p=new PredictedImpacts('one'),allow=(h:typeof hit,tick:number,ordinal:number)=>7-tick<2||p.handled(tick,ordinal,h);
 p.confirm(5,[hit]);expect(p.project(7,7,()=>undefined,allow)).toEqual([]);expect(p.handled(5,0,hit)).toBe(false);
 const shown=new PredictedImpacts('two');shown.confirm(5,[hit]);expect(shown.project(5,5,()=>undefined)).toHaveLength(1);
 expect(shown.project(7,7,()=>undefined,(h,t,o)=>shown.handled(t,o,h))[0]?.age).toBe(2);
 expect(shown.project(15,15,()=>undefined)).toEqual([]);
});
