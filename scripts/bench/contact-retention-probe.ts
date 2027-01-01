/** Private fixture diagnostics only. Read maps without cloning whole simulation graphs. */
export class ContactRetentionProbe {
 private tracked=new Map<string,{tick:number;ordinal:number;attackerId:string;defenderId:string;moveId:string}>();
 private last=new Map<string,string>();
 readonly rows:any[]=[];
 capture(model:any,epoch:string|undefined,phase:string,time:number,confirmed?:{tick:number;hits:any[]}):void{
  const head=model.tick;
  for(const [tick,output]of model.outputs as Map<number,{hits:any[]}>)if(tick>=head-64)for(const [ordinal,h]of output.hits.entries())this.track(epoch,tick,ordinal,h);
  if(confirmed)for(const [ordinal,h]of confirmed.hits.entries())this.track(epoch,confirmed.tick,ordinal,h);
  for(const [key,c]of this.tracked){
   if(c.tick<head-64){this.tracked.delete(key);this.last.delete(key);continue;}
   const anchor=model.checkpoints.get(c.tick),output=model.outputs.get(c.tick),h=output?.hits[c.ordinal];
   const players=anchor?.simulation.data.state.players;
   const identity=(h:any)=>!!h&&h.attackerId===c.attackerId&&h.defenderId===c.defenderId&&h.moveId===c.moveId;
   const confirmedContact=phase==='confirmation'&&confirmed?.tick===c.tick&&identity(confirmed.hits[c.ordinal]);
   const value={checkpoint:!!anchor,output:!!output,event:identity(h),slotOccupied:!!h,hit:h?structuredClone(h):undefined,contactHitlag:(identity(h)?model.contactHitlagAt?.(c.tick,c.ordinal,h):undefined)??[c.attackerId,c.defenderId].map(id=>players?.[id]?.hitlagFramesRemaining??null)};
   const encoded=JSON.stringify(value);
   if(this.last.get(key)!==encoded||confirmedContact){
    this.rows.push({key,epoch,...c,time,phase,confirmedContact,head,confirmedTick:model.confirmedTick,...value});this.last.set(key,encoded);
   }
  }
  if(this.rows.length>4096)this.rows.splice(0,this.rows.length-4096);
 }
 private track(epoch:string|undefined,tick:number,ordinal:number,h:any){const key=JSON.stringify([epoch,tick,ordinal,h.attackerId,h.defenderId,h.moveId]);if(!this.tracked.has(key))this.tracked.set(key,{tick,ordinal,attackerId:h.attackerId,defenderId:h.defenderId,moveId:h.moveId});}
}
