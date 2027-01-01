import {expect,it} from 'vitest';
import {FSMController} from './FSMController.js';
const legacy=(controller:any)=>structuredClone({stateName:controller.stateName,states:[...controller.stateRegistry].map(([name,state]:[unknown,object])=>[name,{...state}])});
it('matches the original complete checkpoint and isolates every active/inactive memory object',()=>{
 const c=new FSMController(),registry=(c as any).stateRegistry as Map<string,Record<string,unknown>>,expected=legacy(c),snapshot=c.createCheckpoint();expect(snapshot).toStrictEqual(expected);
 for(const [name,memory]of snapshot.states){expect(memory).not.toBe(registry.get(name));for(const key of Object.keys(memory))if(typeof memory[key]==='number')memory[key]=999;}
 expect(c.createCheckpoint()).toStrictEqual(expected);const current=c.createCheckpoint();for(const [name,state]of registry)for(const key of Object.keys(state))if(typeof state[key]==='number')state[key]=123;
 expect(current).toStrictEqual(expected);expect(current.states.length).toBe(registry.size);
});
it('preserves scalar edge cases and property order exactly like structured clone',()=>{
 const c=new FSMController(),state=[...(c as any).stateRegistry.values()][0];Object.assign(state,{negativeZero:-0,missing:undefined,nan:NaN,infinity:Infinity,big:12n,text:'value',empty:null});expect(c.createCheckpoint()).toStrictEqual(legacy(c));expect(Object.is(c.createCheckpoint().states[0]![1].negativeZero,-0)).toBe(true);
});
it('falls back for future nested memory, preserving aliases, cycles and collection contents',()=>{
 const c=new FSMController(),states=[...(c as any).stateRegistry.values()],shared:any={list:[1,undefined,-0]};shared.self=shared;shared.map=new Map([['self',shared]]);shared.set=new Set([shared]);states[0].future=shared;states[1].future=shared;
 const result=c.createCheckpoint();expect(result).toStrictEqual(legacy(c));const first=result.states[0]![1].future as any;expect(first).not.toBe(shared);expect(result.states[1]![1].future).toBe(first);expect(first.self).toBe(first);first.list.push(4);expect(shared.list.length).toBe(3);
});
it('preserves structured-clone symbol-key filtering and unsupported-value errors',()=>{
 const c=new FSMController(),state=[...(c as any).stateRegistry.values()][0];state[Symbol('extra')]=1;expect(c.createCheckpoint()).toStrictEqual(legacy(c));
 for(const value of [Symbol('value'),()=>{}]){state.unsupported=value;expect(()=>legacy(c)).toThrow();expect(()=>c.createCheckpoint()).toThrow();}
});
