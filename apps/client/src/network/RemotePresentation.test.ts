import {it,expect} from 'vitest';
import {GameEngine} from '@smash/engine/simulation';
import {RemotePresentation} from './RemotePresentation.js';
const players=()=>new GameEngine({playerIds:['a','b']}).getSnapshot(0,{}).players;
it('blends a small remote same-tick correction without changing local or model records',()=>{
 const p=new RemotePresentation(),a=players(),original=structuredClone(a);p.project(a,1,'a',()=>undefined,0);
 const revised=structuredClone(original);revised.b!.x-=20;revised.a!.x-=20;
 const now=structuredClone(revised);p.project(now,2,'a',()=>revised,1);
 expect(now.b!.x).toBeCloseTo(original.b!.x);expect(now.a!.x).toBe(revised.a!.x);expect(revised.b!.x).toBe(original.b!.x-20);
 const next=structuredClone(revised);p.project(next,2,'a',()=>revised,81);expect(next.b!.x).toBeLessThan(now.b!.x);
});
it('snaps large corrections, contacts and reset instead of smearing a victim or crossing a floor',()=>{
 const p=new RemotePresentation(),a=players();p.project(a,1,'a',()=>undefined,0);
 const large=players();large.b!.x-=100;p.project(large,2,'a',()=>large,1);expect(large.b!.x).toBe(a.b!.x-100);
 const contact=players();contact.b!.state='HITSTUN' as any;contact.b!.x-=20;p.project(contact,3,'a',()=>contact,2);expect(contact.b!.x).toBe(a.b!.x-20);
 p.clear();const reset=players();p.project(reset,4,'a',()=>undefined,3);expect(reset.b!.x).toBe(a.b!.x);
});

it('excludes only a guard actor and does not leave an offset when it returns live',()=>{const r=new RemotePresentation(),initial=new GameEngine({playerIds:['a','b','c']}).getSnapshot(0,{}).players;r.project(initial,1,'a',()=>undefined,0);const revised=structuredClone(initial);revised.b!.x-=20;revised.c!.x-=20;const now=structuredClone(revised);r.project(now,2,'a',()=>revised,1,new Set(['b']));expect(now.b!.x).toBe(revised.b!.x);expect(now.c!.x).toBe(initial.c!.x);const next=structuredClone(revised);r.project(next,3,'a',()=>revised,2);expect(next.b!.x).toBe(revised.b!.x);expect(next.c!.x).toBeGreaterThan(revised.c!.x);});
