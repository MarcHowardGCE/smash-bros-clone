/** Test-only FIFO packet delay. A later ready timer cannot overtake a lane head. */
export class OrderedDelayQueue {
 private lanes=new Map<string,{ready:boolean;fn:()=>void;timer:any}[]>();
 private readonly schedule:(fn:()=>void,ms:number)=>any;
 private readonly cancel:(id:any)=>void;
 constructor(schedule:(fn:()=>void,ms:number)=>any=(fn,ms)=>setTimeout(fn,ms),cancel:(id:any)=>void=id=>clearTimeout(id)){this.schedule=schedule;this.cancel=cancel;}
 send(lane:string,ms:number,fn:()=>void,onReady?:()=>void):void{
  if(!Number.isFinite(ms)||ms<0||ms>2000)throw Error('Invalid packet delay');
  let queue=this.lanes.get(lane);if(!queue){queue=[];this.lanes.set(lane,queue);}if(queue.length>=2048)throw Error('Packet-delay capacity');
  const entry={ready:false,fn,timer:undefined as any};queue.push(entry);
  entry.timer=this.schedule(()=>{onReady?.();entry.ready=true;while(queue![0]?.ready){const first=queue!.shift()!;first.fn();}if(!queue!.length)this.lanes.delete(lane);},ms);
 }
 clear():void{for(const queue of this.lanes.values())for(const entry of queue)this.cancel(entry.timer);this.lanes.clear();}
}
