import { checkpointSchema } from './checkpointSchema.generated.js';
import type { GameEngine } from './GameEngine.js';

type Schema = {kind:string;members?:readonly number[];value?:unknown;items?:readonly number[];item?:number;key?:number;
  properties?:Readonly<Record<string,{optional:boolean;type:number}>>;index?:number|null};
/** Data shape validation, not authentication. Never accept client-authored authoritative state. */
export function assertSimulationCheckpoint(value: unknown): asserts value is ReturnType<GameEngine['createCheckpoint']> {
  const nodes=checkpointSchema.nodes as readonly Schema[];
  let work=0, failure='$';
  const active=new Set<object>();
  function walk(v:unknown,id:number,path:string,depth=0):boolean {
    if(++work>1000000||depth>128){failure=path;return false;}
    const s=nodes[id]!;
    const fail=()=>{failure=path;return false;};
    switch(s.kind){
      case 'unknown': return true; // FSM instance-memory keys/values are checked against its registry before restore.
      case 'never': return fail();
      case 'undefined': return v===undefined||fail();
      case 'null': return v===null||fail();
      case 'literal': return v===s.value||fail();
      case 'string': return typeof v==='string'||fail();
      case 'boolean': return typeof v==='boolean'||fail();
      case 'number': return (typeof v==='number'&&Number.isFinite(v))||fail();
      case 'union': return s.members!.some(member=>walk(v,member,path,depth+1))||fail();
    }
    if(typeof v!=='object'||v===null||active.has(v))return fail();
    if(Object.getOwnPropertySymbols(v).length)return fail();
    const descriptors=Object.getOwnPropertyDescriptors(v);
    if(Object.values(descriptors).some(d=>!('value' in d)))return fail();
    active.add(v);
    let valid=false;
    const child=(x:unknown,type:number,key:string)=>walk(x,type,path+'.'+key,depth+1);
    if(s.kind==='array'||s.kind==='tuple'){
      valid=Array.isArray(v)&&Object.keys(v).length===v.length&&Object.keys(descriptors).length===v.length+1&&
        (s.kind!=='tuple'||v.length===s.items!.length)&&
        v.every((item,i)=>Object.hasOwn(v,i)&&child(item,s.kind==='tuple'?s.items![i]!:s.item!,String(i)));
    }else if(s.kind==='map'){
      valid=v instanceof Map&&Object.getPrototypeOf(v)===Map.prototype&&Object.keys(descriptors).length===0&&
        [...v].every(([key,item],i)=>child(key,s.key!,i+'.key')&&child(item,s.value as number,i+'.value'));
    }else if(s.kind==='set'){
      valid=v instanceof Set&&Object.getPrototypeOf(v)===Set.prototype&&Object.keys(descriptors).length===0&&
        [...v].every((item,i)=>child(item,s.item!,String(i)));
    }else if(s.kind==='object'){
      const properties=s.properties!;
      valid=Object.getPrototypeOf(v)===Object.prototype&&Object.values(descriptors).every(d=>d.enumerable===true)&&
        Object.entries(properties).every(([key,p])=>Object.hasOwn(v,key)?child((v as Record<string,unknown>)[key],p.type,key):p.optional)&&
        Object.keys(v).every(key=>Object.hasOwn(properties,key)||
          (s.index!==null&&s.index!==undefined&&child((v as Record<string,unknown>)[key],s.index,key)));
    }
    active.delete(v);
    return valid||fail();
  }
  if(!walk(value,checkpointSchema.entry,'$'))throw new Error('Invalid simulation checkpoint schema at '+failure);
}
