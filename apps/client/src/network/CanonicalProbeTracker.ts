import {CanonicalInputClock,type TickProbe} from '@smash/engine';
/** Client-local probe correlation. Never trust reflected client timestamps. */
export class CanonicalProbeTracker{
  private counter=0;
  private readonly pending=new Map<string,number>();
  constructor(private readonly clock:CanonicalInputClock,private readonly epoch:string,private readonly generation:number){}
  request(now:number):{id:string;epoch:string;generation:number}{
    if(!Number.isFinite(now)||now<0)throw Error('Invalid probe time');
    for(const [id,sent]of this.pending)if(now-sent>2000)this.pending.delete(id);
    if(this.pending.size>=8)throw Error('Too many pending probes');
    const id=String(this.counter++);this.pending.set(id,now);return {id,epoch:this.epoch,generation:this.generation};
  }
  receive(reply:unknown,now:number):boolean{
    if(!reply||typeof reply!=='object'||!Number.isFinite(now))return false;
    const data=reply as Record<string,unknown>;
    if(data.ok!==true||data.epoch!==this.epoch||data.generation!==this.generation||typeof data.id!=='string')return false;
    const sent=this.pending.get(data.id);if(sent===undefined)return false;this.pending.delete(data.id);
    if(now<sent||now-sent>2000||typeof data.serverTick!=='number'||typeof data.serverProcessingMs!=='number')return false;
    const probe:TickProbe={epoch:this.epoch,generation:this.generation,clientSentMs:sent,clientReceivedMs:now,serverTick:data.serverTick,serverProcessingMs:data.serverProcessingMs};
    return this.clock.observe(probe);
  }
  clear():void{this.pending.clear();}
}
